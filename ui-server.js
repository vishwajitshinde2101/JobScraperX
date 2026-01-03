const express = require('express');
const path = require('path');
const { exec } = require('child_process');
const fs = require('fs');

const app = express();
const PORT = 3000;

// Middleware
app.use(express.json());
app.use(express.static('public'));

// API endpoint to start scraping
app.post('/scrape', async (req, res) => {
    const { platform, url, outputPath } = req.body;

    if (!platform || !url) {
        return res.status(400).json({ error: 'Platform and URL are required' });
    }

    let scraper;
    if (platform === 'hirist') {
        scraper = 'scraper.js';
    } else if (platform === 'indeed') {
        scraper = 'indeed-scraper.js';
    } else if (platform === 'linkedin') {
        scraper = 'linkedin-scraper.js';
    } else if (platform === 'google') {
        scraper = 'google-careers-scraper.js';
    } else if (platform === 'foundit') {
        scraper = 'foundit-scraper.js';
    } else if (platform === 'shine') {
        scraper = 'shine-scraper.js';
    } else if (platform === 'naukri') {
        scraper = 'naukri-scraper.js';
    } else if (platform === 'ziprecruiter') {
        scraper = 'ziprecruiter-scraper.js';
    } else if (platform === 'simplyhired') {
        scraper = 'simplyhired-scraper.js';
    } else if (platform === 'dice') {
        scraper = 'dice-scraper.js';
    } else {
        return res.status(400).json({ error: 'Invalid platform' });
    }

    const command = `node ${scraper} "${url}"`;

    console.log(`Starting scraper: ${command}`);

    exec(command, { maxBuffer: 1024 * 1024 * 10 }, (error, stdout, stderr) => {
        if (error) {
            console.error(`Error: ${error.message}`);
            return res.status(500).json({ error: error.message, output: stdout });
        }

        // Find the generated file
        const files = fs.readdirSync('.')
            .filter(f => f.endsWith('.xlsx'))
            .map(f => ({ name: f, time: fs.statSync(f).mtime }))
            .sort((a, b) => b.time - a.time);

        const latestFile = files.length > 0 ? files[0].name : null;

        // Move file if output path is specified
        if (outputPath && latestFile) {
            try {
                const destination = path.join(outputPath, latestFile);
                fs.renameSync(latestFile, destination);
                res.json({
                    success: true,
                    output: stdout,
                    file: destination
                });
            } catch (err) {
                res.json({
                    success: true,
                    output: stdout,
                    file: latestFile,
                    warning: `Could not move to ${outputPath}: ${err.message}`
                });
            }
        } else {
            res.json({
                success: true,
                output: stdout,
                file: latestFile
            });
        }
    });
});

// Serve the HTML UI
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
    console.log(`
╔══════════════════════════════════════════════════════════╗
║                                                          ║
║          Job Scraper UI Server Running!                 ║
║                                                          ║
║          Open your browser and go to:                    ║
║          http://localhost:${PORT}                           ║
║                                                          ║
╚══════════════════════════════════════════════════════════╝
    `);
});
