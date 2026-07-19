const fs = require('fs');
const path = require('path');
const { Parser } = require('acorn');

const filePath = path.join(__dirname, 'client/contract-detail.js');
const code = fs.readFileSync(filePath, 'utf8');

try {
  Parser.parse(code, { ecmaVersion: 'latest' });
  console.log('No syntax errors found!');
} catch (e) {
  console.error('Syntax error:', e.message);
  console.error('Stack:', e.stack);
  
  // Show line number
  if (e.loc) {
    const lineNum = e.loc.line;
    const colNum = e.loc.column;
    console.log('\nError at line', lineNum, 'column', colNum);
    const lines = code.split('\n');
    const start = Math.max(0, lineNum - 3);
    const end = Math.min(lines.length, lineNum + 2);
    for (let i = start; i < end; i++) {
      const prefix = i === lineNum - 1 ? '>> ' : '   ';
      console.log(prefix + (i + 1) + ': ' + lines[i]);
    }
  }
}
