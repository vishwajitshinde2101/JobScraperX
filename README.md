# Job Scraper - Hirist & Indeed

A comprehensive Node.js web scraping tool for extracting job listings from Hirist.tech and Indeed.com with both CLI and Web UI interfaces.

## Features

- ✅ Scrapes job listings from Hirist.tech and Indeed.com
- ✅ Extracts comprehensive job details (title, company, location, salary, skills, etc.)
- ✅ Saves data to properly formatted Excel (XLSX) files
- ✅ **Web UI** for easy point-and-click operation
- ✅ Command-line interface for automation
- ✅ Custom output path support

## Installation

1. Make sure you have Node.js installed (version 14 or higher)

2. Install dependencies:
```bash
npm install
```

This will install:
- `puppeteer` - For browser automation
- `xlsx` - For Excel file generation
- `express` - For web UI server
- Other required dependencies

## Usage

### Option 1: Web UI (Recommended for Beginners)

The easiest way to use the scraper is through the web interface:

1. **Start the UI server:**
```bash
node ui-server.js
```

2. **Open your browser** and go to:
```
http://localhost:3000
```

3. **Use the interface:**
   - Select platform (Hirist or Indeed)
   - Paste the job search URL
   - (Optional) Specify where to save the file
   - Click "Start Scraping"
   - Wait for completion and download your Excel file!

### Option 2: Command Line

#### Hirist.tech Scraper

**Default (Java jobs):**
```bash
node scraper.js
```

**Custom URL:**
```bash
node scraper.js "https://www.hirist.tech/k/python-jobs"
node scraper.js "https://www.hirist.tech/k/data-scientist-jobs"
node scraper.js "https://www.hirist.tech/k/remote-jobs"
```

#### Indeed.com Scraper

**Default (Java developer jobs):**
```bash
node indeed-scraper.js
```

**Custom URL:**
```bash
node indeed-scraper.js "https://in.indeed.com/jobs?q=python+developer"
node indeed-scraper.js "https://in.indeed.com/jobs?q=data+scientist&l=Mumbai"
```

## Output

All scrapers create timestamped Excel files:
```
hirist_jobs_2026-01-02T16-51-26.xlsx
indeed_jobs_2026-01-02T18-30-45.xlsx
```

The Excel files contain columns:
- Job Title
- Company
- Location
- Experience Required
- Salary/CTC
- Skills/Technologies
- Job Description
- Job Link
- Posted Date

## File Structure

```
Utility/
├── package.json              # Project dependencies
├── scraper.js               # Hirist.tech scraper (CLI)
├── indeed-scraper.js        # Indeed.com scraper (CLI)
├── ui-server.js             # Web UI server
├── public/
│   └── index.html           # Web UI interface
├── verify.js                # Verification script
├── README.md                # This file
└── *.xlsx                   # Generated Excel files
```

## Example URLs

### Hirist.tech

```bash
# Backend Development
https://www.hirist.tech/k/java-jobs
https://www.hirist.tech/k/python-jobs
https://www.hirist.tech/k/nodejs-jobs

# Frontend Development
https://www.hirist.tech/k/reactjs-jobs
https://www.hirist.tech/k/angularjs-jobs

# Data Science / AI
https://www.hirist.tech/k/data-scientist-jobs
https://www.hirist.tech/k/machine-learning-jobs
https://www.hirist.tech/k/artificial-intelligence-jobs

# DevOps
https://www.hirist.tech/k/aws-jobs
https://www.hirist.tech/k/kubernetes-jobs
https://www.hirist.tech/k/docker-jobs
```

### Indeed.com

```bash
# General searches
https://in.indeed.com/jobs?q=java+developer
https://in.indeed.com/jobs?q=python+developer
https://in.indeed.com/jobs?q=data+scientist

# Location-specific
https://in.indeed.com/jobs?q=java+developer&l=Bangalore
https://in.indeed.com/jobs?q=react+developer&l=Mumbai

# Remote jobs
https://in.indeed.com/jobs?q=software+engineer&l=remote
```

## How It Works

### Hirist Scraper
1. Launches headless Chrome using Puppeteer
2. Navigates to the Hirist.tech URL
3. Waits for JavaScript-rendered job listings
4. Scrolls to load lazy-loaded content
5. Extracts job data using intelligent text parsing
6. Saves to Excel with formatted columns

### Indeed Scraper
1. Similar process to Hirist scraper
2. Uses Indeed-specific selectors
3. Handles Indeed's dynamic content loading
4. Parses job cards and extracts structured data

### Web UI
1. Express.js server provides the interface
2. User submits scraping job through web form
3. Server executes appropriate scraper
4. Returns results and file location to user
5. Optionally moves file to user-specified location

## Verifying Output

To verify the Excel file content:

```bash
node verify.js
```

This will show you a sample of the scraped data from the most recent Excel file.

## Troubleshooting

### No jobs found

If the scraper finds 0 jobs, it will save debug files:
- `debug_screenshot.png` or `indeed_debug_screenshot.png` - Visual representation
- `debug_page.html` or `indeed_debug_page.html` - HTML source

### UI not loading

Make sure:
- Port 3000 is not already in use
- All dependencies are installed (`npm install`)
- You're accessing the correct URL (`http://localhost:3000`)

### Permission errors

The scraper needs write permissions in the current directory or specified output path.

## Tips

- For multiple pages of results, run the scraper multiple times with different page URLs
- Be respectful - don't run the scraper too frequently on the same site
- The scrapers may break if websites change their HTML structure
- Hirist scraper is more stable than Indeed (Indeed uses complex anti-bot measures)

## Important Notes

- **Hirist scraper works well** - tested and confirmed working
- **Indeed scraper may have issues** - Indeed has anti-scraping measures
- Maximum ~20-40 jobs per page depending on search results
- Web UI is the easiest way to use the tool
- All scrapers run in headless mode (you won't see the browser)
- Files are saved with timestamps to prevent overwriting

## Advanced Usage

### Running headless=false (See the browser)

Edit `scraper.js` or `indeed-scraper.js`:
```javascript
headless: false  // Change from 'new' to false
```

### Customizing output path via UI

Simply fill in the "Save Location" field in the web interface with your desired path:
```
/Users/your-username/Desktop/jobs
C:\Users\your-username\Desktop\jobs  (Windows)
```

### Automating with scripts

Create a bash script to run multiple searches:
```bash
#!/bin/bash
node scraper.js "https://www.hirist.tech/k/java-jobs"
node scraper.js "https://www.hirist.tech/k/python-jobs"
node scraper.js "https://www.hirist.tech/k/nodejs-jobs"
```

## License

MIT

## Author

Created for web scraping Hirist.tech and Indeed.com job listings.

## Support

For issues or questions:
1. Check the debug files (screenshot and HTML)
2. Ensure your URL is correct
3. Try the web UI if CLI isn't working
4. Verify all dependencies are installed

---

**Happy Job Hunting! 🎯**
