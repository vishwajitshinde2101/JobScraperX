const xlsx = require('xlsx');

// Read the most recent XLSX file
const fs = require('fs');
const files = fs.readdirSync('.').filter(f => f.endsWith('.xlsx'));
const latestFile = files.sort().reverse()[0];

console.log(`Reading file: ${latestFile}\n`);

const workbook = xlsx.readFile(latestFile);
const sheetName = workbook.SheetNames[0];
const worksheet = workbook.Sheets[sheetName];
const data = xlsx.utils.sheet_to_json(worksheet);

console.log(`Total jobs found: ${data.length}\n`);
console.log('Sample of first 3 jobs:\n');
console.log('='.repeat(80));

data.slice(0, 3).forEach((job, index) => {
    console.log(`\nJob #${index + 1}:`);
    console.log(`Title: ${job['Job Title']}`);
    console.log(`Company: ${job['Company']}`);
    console.log(`Location: ${job['Location']}`);
    console.log(`Experience: ${job['Experience']}`);
    console.log(`Salary: ${job['Salary']}`);
    console.log(`Skills: ${job['Skills'].substring(0, 100)}${job['Skills'].length > 100 ? '...' : ''}`);
    console.log(`Job Link: ${job['Job Link']}`);
    console.log(`Posted Date: ${job['Posted Date']}`);
    console.log('-'.repeat(80));
});

console.log(`\n✓ Successfully verified ${data.length} jobs in ${latestFile}`);
