# Quick Start Guide 🚀

## How to Use the Web UI (Easiest Method)

### Step 1: Start the Server

Open your terminal in this directory and run:

```bash
node ui-server.js
```

You should see:
```
╔══════════════════════════════════════════════════════════╗
║                                                          ║
║          Job Scraper UI Server Running!                 ║
║                                                          ║
║          Open your browser and go to:                    ║
║          http://localhost:3000                           ║
║                                                          ║
╚══════════════════════════════════════════════════════════╝
```

### Step 2: Open the Web Interface

Open your browser and visit:
```
http://localhost:3000
```

### Step 3: Fill the Form

1. **Select Platform:** Choose either "Hirist.tech" or "Indeed.com"

2. **Paste URL:** Copy and paste the job search URL from the website

   Examples:
   - Hirist: `https://www.hirist.tech/k/java-jobs`
   - Indeed: `https://in.indeed.com/jobs?q=java+developer`

3. **Save Location (Optional):** Leave empty to save in current directory, or specify a path like:
   - Mac/Linux: `/Users/your-name/Desktop/jobs`
   - Windows: `C:\Users\your-name\Desktop\jobs`

4. **Click "Start Scraping"**

### Step 4: Wait for Results

The scraper will run and show you:
- Progress indicator
- Completion message
- Location of the saved Excel file

### Step 5: Open Your Excel File

Find the file in your specified location (or current directory) with a name like:
- `hirist_jobs_2026-01-02T16-51-26.xlsx`
- `indeed_jobs_2026-01-02T18-30-45.xlsx`

---

## Command Line Method (For Advanced Users)

### Hirist.tech
```bash
node scraper.js "https://www.hirist.tech/k/java-jobs"
```

### Indeed.com
```bash
node indeed-scraper.js "https://in.indeed.com/jobs?q=java+developer"
```

---

## Need Help?

- **UI not working?** Make sure you ran `npm install` first
- **No jobs found?** The website structure might have changed
- **Want more features?** Check the full README.md

---

## That's It!

The Hirist scraper is working perfectly and ready to use. The Indeed scraper may have limitations due to anti-scraping measures.

**Enjoy scraping! 🎉**
