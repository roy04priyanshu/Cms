from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.section import WD_SECTION
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.style import WD_STYLE_TYPE

ROOT = Path(__file__).parent
OUT = ROOT / 'Internship_Project_Report_Priyanshu_Roy.docx'
ASSETS = ROOT / 'report_assets'
ASSETS.mkdir(exist_ok=True)

NAVY = '#0B3C5D'
BLUE = '#1682B8'
LIGHT = 'EAF3F8'
GREY = '#637A8A'
GOLD = '#F3A720'

def font(size, bold=False, mono=False):
    candidates = ([r'C:\\Windows\\Fonts\\consolab.ttf', r'C:\\Windows\\Fonts\\consola.ttf'] if mono else
                  [r'C:\\Windows\\Fonts\\arialbd.ttf', r'C:\\Windows\\Fonts\\arial.ttf'] if bold else
                  [r'C:\\Windows\\Fonts\\arial.ttf'])
    for p in candidates:
        if Path(p).exists(): return ImageFont.truetype(p, size)
    return ImageFont.load_default()

def make_logo():
    im = Image.new('RGBA', (820, 230), 'white')
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((18, 18, 802, 212), radius=28, fill=NAVY)
    d.ellipse((52, 54, 176, 178), fill='white')
    d.polygon([(78, 126), (113, 78), (150, 126)], fill=GOLD)
    d.line((82, 142, 146, 142), fill=BLUE, width=12)
    d.text((208, 52), 'NHPC', font=font(76, True), fill='white')
    d.text((212, 143), 'Contract Management System', font=font(26), fill='#D7E9F4')
    im.save(ASSETS / 'nhpc_cms_mark.png')

def make_login_preview():
    im = Image.new('RGB', (1400, 850), '#eef4f7'); d = ImageDraw.Draw(im)
    d.rectangle((0,0,1400,96), fill=NAVY)
    d.text((54,28), 'NHPC', font=font(38, True), fill='white')
    d.text((1170,36), 'Contract Management System', font=font(17), fill='#D7E9F4')
    d.rounded_rectangle((410,150,990,720), radius=18, fill='white', outline='#d8e4eb', width=2)
    d.rounded_rectangle((615,190,785,242), radius=12, fill=NAVY)
    d.text((650,201), 'NHPC', font=font(27, True), fill='white')
    d.text((508,280), 'Contract Management System', font=font(35, True), fill=NAVY)
    d.text((590,328), 'Sign in to continue', font=font(20), fill=GREY)
    d.text((510,402), 'Username / Employee ID', font=font(18, True), fill=NAVY)
    d.rounded_rectangle((510,434,890,490), radius=6, fill='#fafcfd', outline='#b8cad5', width=2)
    d.text((532,451), 'Enter your username', font=font(17), fill='#8a9aa6')
    d.text((510,524), 'Password', font=font(18, True), fill=NAVY)
    d.rounded_rectangle((510,556,890,612), radius=6, fill='#fafcfd', outline='#b8cad5', width=2)
    d.text((532,573), 'Enter your password', font=font(17), fill='#8a9aa6')
    d.rounded_rectangle((510,647,890,700), radius=6, fill=BLUE)
    d.text((665,660), 'Sign In', font=font(21, True), fill='white')
    im.save(ASSETS / 'login_interface_preview.png')

def make_code_image(filename, title, text):
    lines = text.splitlines()
    width, height = 1500, 120 + len(lines)*38
    im = Image.new('RGB', (width, height), '#15202B'); d = ImageDraw.Draw(im)
    d.rectangle((0,0,width,75), fill='#0B3C5D')
    d.text((35,20), title, font=font(26, True), fill='white')
    y=94
    for i,line in enumerate(lines,1):
        d.text((28,y), f'{i:>2}', font=font(20, mono=True), fill='#79909e')
        color = '#D6E7F0'
        if line.strip().startswith('//') or line.strip().startswith('--'): color = '#80B880'
        elif 'const ' in line or 'function ' in line or 'CREATE ' in line: color = '#7DD3FC'
        d.text((92,y), line[:112], font=font(20, mono=True), fill=color)
        y += 38
    im.save(ASSETS / filename)

def shade(cell, color):
    tcPr = cell._tc.get_or_add_tcPr(); shd=OxmlElement('w:shd'); shd.set(qn('w:fill'), color); tcPr.append(shd)

def set_cell_margins(cell, top=100, start=120, bottom=100, end=120):
    tc = cell._tc; tcPr=tc.get_or_add_tcPr(); tcMar=tcPr.first_child_found_in('w:tcMar')
    if tcMar is None: tcMar=OxmlElement('w:tcMar'); tcPr.append(tcMar)
    for side, value in [('top',top),('start',start),('bottom',bottom),('end',end)]:
        node=tcMar.find(qn(f'w:{side}'))
        if node is None: node=OxmlElement(f'w:{side}'); tcMar.append(node)
        node.set(qn('w:w'),str(value)); node.set(qn('w:type'),'dxa')

def set_repeat_table_header(row):
    trPr=row._tr.get_or_add_trPr(); el=OxmlElement('w:tblHeader'); el.set(qn('w:val'),'true'); trPr.append(el)

def add_page_number(paragraph):
    paragraph.alignment=WD_ALIGN_PARAGRAPH.CENTER
    run=paragraph.add_run('Page ')
    fldChar1=OxmlElement('w:fldChar'); fldChar1.set(qn('w:fldCharType'),'begin')
    instrText=OxmlElement('w:instrText'); instrText.set(qn('xml:space'),'preserve'); instrText.text='PAGE'
    fldChar2=OxmlElement('w:fldChar'); fldChar2.set(qn('w:fldCharType'),'end')
    run._r.append(fldChar1); run._r.append(instrText); run._r.append(fldChar2)

def add_caption(doc, text):
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_before=Pt(3); p.paragraph_format.space_after=Pt(10)
    r=p.add_run(text); r.italic=True; r.font.size=Pt(9); r.font.color.rgb=RGBColor.from_string(GREY.lstrip('#'))

def setup(doc):
    sec=doc.sections[0]
    sec.top_margin=Inches(.8); sec.bottom_margin=Inches(.75); sec.left_margin=Inches(.85); sec.right_margin=Inches(.85)
    sec.header_distance=Inches(.35); sec.footer_distance=Inches(.35)
    styles=doc.styles
    normal=styles['Normal']; normal.font.name='Calibri'; normal._element.rPr.rFonts.set(qn('w:eastAsia'),'Calibri'); normal.font.size=Pt(10.5)
    normal.paragraph_format.space_after=Pt(6); normal.paragraph_format.line_spacing=1.12
    for name,size,color,before,after in [('Heading 1',16,BLUE,14,7),('Heading 2',12,NAVY,10,5),('Heading 3',11,NAVY,8,4)]:
        s=styles[name]; s.font.name='Calibri'; s.font.size=Pt(size); s.font.bold=True; s.font.color.rgb=RGBColor.from_string(color.lstrip('#'))
        s.paragraph_format.space_before=Pt(before); s.paragraph_format.space_after=Pt(after)
    hdr=sec.header.paragraphs[0]; hdr.text='NHPC | Contract Management System | Internship Project Report'; hdr.alignment=WD_ALIGN_PARAGRAPH.RIGHT
    for r in hdr.runs: r.font.size=Pt(8); r.font.color.rgb=RGBColor.from_string(GREY.lstrip('#'))
    add_page_number(sec.footer.paragraphs[0])

def metadata_table(doc, rows):
    table=doc.add_table(rows=0, cols=2); table.alignment=WD_TABLE_ALIGNMENT.CENTER; table.style='Table Grid'
    for label,value in rows:
        cells=table.add_row().cells; cells[0].width=Inches(2); cells[1].width=Inches(4.5)
        cells[0].text=label; cells[1].text=value
        shade(cells[0], LIGHT)
        for i,c in enumerate(cells):
            set_cell_margins(c); c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
            for r in c.paragraphs[0].runs: r.font.size=Pt(10); r.bold=(i==0); r.font.color.rgb=RGBColor.from_string(NAVY.lstrip('#') if i==0 else '222222')
    doc.add_paragraph().paragraph_format.space_after=Pt(2)

def add_bullets(doc, items):
    for x in items:
        p=doc.add_paragraph(style='List Bullet'); p.add_run(x)

def main():
    make_logo(); make_login_preview()
    login_html=(ROOT/'client'/'login.html').read_text(encoding='utf-8')
    server_js=(ROOT/'server'/'server.js').read_text(encoding='utf-8')
    schema=(ROOT/'server'/'schema.sql').read_text(encoding='utf-8')
    make_code_image('login_code_snapshot.png','client/login.html - login form excerpt','\n'.join(login_html.splitlines()[8:42]))
    make_code_image('api_code_snapshot.png','server/server.js - authentication middleware excerpt','\n'.join(server_js.splitlines()[81:109]))
    make_code_image('schema_code_snapshot.png','server/schema.sql - core contract schema excerpt','\n'.join(schema.splitlines()[25:58]))
    doc=Document(); setup(doc)
    # Cover
    doc.add_paragraph().paragraph_format.space_after=Pt(20)
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.add_run().add_picture(str(ASSETS/'nhpc_cms_mark.png'), width=Inches(5.75))
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.space_before=Pt(25); p.paragraph_format.space_after=Pt(8)
    r=p.add_run('INTERNSHIP PROJECT REPORT'); r.bold=True; r.font.size=Pt(23); r.font.color.rgb=RGBColor.from_string(NAVY.lstrip('#'))
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.space_after=Pt(28)
    r=p.add_run('Contract Management System (CMS)'); r.bold=True; r.font.size=Pt(18); r.font.color.rgb=RGBColor.from_string(BLUE.lstrip('#'))
    metadata_table(doc,[('Prepared by','Priyanshu Roy'),('Internship Period','22 June 2026 to 20 July 2026'),('Organization','NHPC Limited'),('Under the Supervision of','Mr. Tapan Banerjee, Senior Manager (IT), NHPC Ltd.'),('Project Title','Design and Development of a Contract Management System')])
    p=doc.add_paragraph(); p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.paragraph_format.space_before=Pt(32)
    r=p.add_run('Submitted in partial fulfillment of internship requirements'); r.italic=True; r.font.size=Pt(10); r.font.color.rgb=RGBColor.from_string(GREY.lstrip('#'))
    doc.add_page_break()
    # Certificate
    doc.add_heading('Certificate',0)
    doc.add_paragraph('This is to certify that Priyanshu Roy completed the internship project titled “Contract Management System (CMS)” at NHPC Limited during the period 22 June 2026 to 20 July 2026. The work was carried out under the guidance and supervision of Mr. Tapan Banerjee, Senior Manager (IT), NHPC Ltd.')
    doc.add_paragraph('\n\nSupervisor Signature: ________________________________')
    doc.add_paragraph('Mr. Tapan Banerjee\nSenior Manager (IT), NHPC Ltd.')
    doc.add_page_break()
    # Acknowledgement
    doc.add_heading('Acknowledgement',0)
    doc.add_paragraph('I sincerely thank NHPC Limited for providing me the opportunity to undertake this internship project. I am especially grateful to Mr. Tapan Banerjee, Senior Manager (IT), for his guidance, feedback, and encouragement throughout the project. I also thank the IT team for helping me understand how a structured contract-management solution can support administrative efficiency, record accuracy, and timely decision-making.')
    doc.add_heading('Executive Summary',1)
    doc.add_paragraph('The Contract Management System is a web-based application designed to organize the lifecycle of organizational contracts. The system centralizes vendor records, contract details, Performance Bank Guarantee (PBG) information, invoices, payments, extensions, supporting documents, and user authentication. It is intended to reduce dependency on fragmented manual records and provide a clearer operational view of contract status.')
    doc.add_heading('Table of Contents',1)
    for line in ['1. Introduction and Objectives','2. Scope and Requirements','3. System Design and Technology','4. Implementation Details','5. Screenshots and Source-Code Snapshots','6. Testing and Outcomes','7. Conclusion and Future Scope']:
        doc.add_paragraph(line, style='List Number')
    doc.add_page_break()
    # Main body
    doc.add_heading('1. Introduction and Objectives',1)
    doc.add_paragraph('Contract administration involves multiple related records, approvals, time periods, financial values, and compliance documents. The project develops a single web application where authorized users can maintain these records and review contract-related information from a unified interface.')
    doc.add_heading('Project Objectives',2)
    add_bullets(doc,['Maintain vendor and contract information in a structured database.','Track contract lifecycle status including activation, closure, termination, and extensions.','Record PBG, agreement, integrity-pact, and NDA requirements.','Track invoices, deductions, processed payments, and UTR references.','Provide a responsive, authenticated interface for authorized NHPC users.','Maintain documentary evidence against each contract.'])
    doc.add_heading('2. Scope and Requirements',1)
    doc.add_paragraph('The implementation is designed around practical contract-record workflows. Contracts are linked to vendors; each contract can carry compliance information, several extensions, invoices, payments, terminations, and uploaded documents. Secure access is included through token-based authentication.')
    metadata_table(doc,[('User Roles','Administrator, Manager, Viewer'),('Core Records','Vendors, contracts, PBG, invoices, payments, extensions'),('Document Evidence','LOA, PBG, agreement, invoice, and other related files'),('Key Controls','Input validation, status checks, authenticated API routes')])
    doc.add_heading('3. System Design and Technology',1)
    doc.add_paragraph('The system follows a client-server architecture. The browser interface sends requests to an Express.js backend. The backend applies authentication, validates business data, and communicates with a MySQL database through a connection pool.')
    add_bullets(doc,['Frontend: HTML5, CSS3, and JavaScript.','Backend: Node.js with Express.js.','Database: MySQL 8.0.','Authentication: JSON Web Token (JWT) with bcrypt password verification.','File handling: Multer middleware for document uploads.'])
    doc.add_heading('Data Model',2)
    doc.add_paragraph('The database defines individual entities for vendors, contracts, PBG details, invoices, payments, extensions, terminations, documents, and users. Foreign-key relationships preserve links between a contract and its operational records.')
    doc.add_heading('4. Implementation Details',1)
    doc.add_heading('Authentication and Authorization',2)
    doc.add_paragraph('The login route checks the user name and password, compares the password against the stored bcrypt hash, and creates an eight-hour JWT for a successful session. Protected API routes require the token before returning or changing operational data.')
    doc.add_heading('Contract Lifecycle Processing',2)
    doc.add_paragraph('A contract can be activated, extended, closed, terminated, or reactivated according to the available status fields. The implementation also checks whether a contract is active, not closed, and not terminated before allowing financial transactions.')
    doc.add_heading('Financial and Document Tracking',2)
    doc.add_paragraph('Invoice data captures gross and tax components, while payment data records deductions, net payment, UTR number, process date, and payment date. Supporting files are stored as contract documents, providing an evidence trail for key actions.')
    doc.add_page_break()
    doc.add_heading('5. Screenshots and Source-Code Snapshots',1)
    doc.add_paragraph('The following pages show the interface treatment and selected extracts from the project files. The source-code snapshots are generated directly from the submitted project files.')
    doc.add_picture(str(ASSETS/'login_interface_preview.png'), width=Inches(6.5)); add_caption(doc,'Figure 1. Login interface for the NHPC Contract Management System.')
    doc.add_picture(str(ASSETS/'login_code_snapshot.png'), width=Inches(6.5)); add_caption(doc,'Figure 2. Login page HTML excerpt: branding, title, and credential form.')
    doc.add_page_break()
    doc.add_picture(str(ASSETS/'api_code_snapshot.png'), width=Inches(6.5)); add_caption(doc,'Figure 3. Server-side JavaScript excerpt: token authentication middleware.')
    doc.add_picture(str(ASSETS/'schema_code_snapshot.png'), width=Inches(6.5)); add_caption(doc,'Figure 4. MySQL schema excerpt: contract table and lifecycle fields.')
    doc.add_heading('6. Testing and Outcomes',1)
    doc.add_paragraph('The project was reviewed through static inspection of the user interface, authentication flow, route protection, database relationships, and server-side validation rules. The application demonstrates how contract records can be consolidated for easier monitoring and retrieval.')
    add_bullets(doc,['Login form validates missing user name and password before submission.','Protected API middleware rejects missing, invalid, or expired tokens.','Database schema uses unique keys and foreign keys for record consistency.','Contract status conditions help prevent transactions on inactive, closed, or terminated contracts.','Responsive CSS supports use across standard desktop and smaller screen widths.'])
    doc.add_heading('7. Conclusion and Future Scope',1)
    doc.add_paragraph('The Contract Management System provides a practical foundation for digital management of vendor contracts and related financial/compliance records. The project combines a simple user experience with secure API access and a normalized relational database design.')
    doc.add_heading('Future Enhancements',2)
    add_bullets(doc,['Automated email reminders for contract expiry, PBG validity, and pending approvals.','Role-based permissions at feature level and full audit logging.','Dashboard charts and exportable management reports.','Document versioning, advanced search, and workflow-based approvals.','Integration with organizational ERP and notification services.'])
    doc.add_paragraph('\nPrepared by: Priyanshu Roy', style='Normal').runs[0].bold=True
    doc.save(OUT)
    print(OUT)

if __name__ == '__main__': main()
