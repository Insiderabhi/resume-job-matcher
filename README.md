# ResumeMatch AI

An open-source, 100% free-forever resume-to-job matching web app built with **Next.js**, **Transformers.js**, **PDF.js**, and **Tesseract.js**. Zero API keys, zero free trials, and zero backend GPUs required.

## Features
- **Multi-Format Resume Upload:** Supports `.pdf`, `.txt`/`.md`, and image/photo resumes (`.png`, `.jpg`, `.webp`) using in-browser OCR (`tesseract.js`) and PDF text extraction (`pdfjs-dist`).
- **Open-Source In-Browser AI Matching:** Uses `Xenova/all-MiniLM-L6-v2` via `@huggingface/transformers` to compute semantic similarity between your resume and live job listings (with a fast keyword fallback).
- **Live Public Job Feeds:** Fetches real-time jobs from **Arbeitnow** and **Remotive** via `/api/jobs` with no API keys required.
- **Multi-Select & Apply Assistant:** Select multiple matched jobs, generate tailored cover letters, open the company career pages directly, and track applied roles in `localStorage`.

## Local Development
```bash
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

## Deploy to GitHub & Vercel
1. Push this directory to a new GitHub repository.
2. Import the repository in [Vercel](https://vercel.com/new) and click **Deploy** (no environment variables needed).
