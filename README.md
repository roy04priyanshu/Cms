# NHPC Contract Management System (CMS)

A web-based platform for managing contracts, vendors, invoices, payments, and extension records for NHPC projects.

---

## 📌 Features

* **Interactive Dashboard:** Live summary cards displaying active contract counts, total disbursements, and pending invoices.
* **Contract Management:** Full lifecycle tracking of contracts, including vendor assignment, contract values, validity dates, extensions, and direct links to detailed view pages.
* **Vendor Directory:** Overview of vendor records and associated contract activities.
* **Invoice & Payment Tracking:** Log and calculate invoice totals (gross amount + tax) and monitor disbursement statuses against active contracts.
* **Search & Filters:** Real-time search across contracts, project sites, and vendors.
* **Responsive Modals:** User-friendly modal dialogs for adding and editing contracts, extensions, invoices, and payments.

---

## 📁 Repository Structure

```text
├── index.html            # Main dashboard layout, navigation, tables, and modal templates
├── contract-detail.html  # Detailed single-contract view with Tabbed navigation
├── app.js                # Core frontend functionality for main dashboard pages
├── contract-detail.js    # Logic for individual contract view, tabs, and action modals
└── style.css             # Unified styling and responsive layout rules
