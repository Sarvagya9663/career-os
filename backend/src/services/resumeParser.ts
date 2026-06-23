// resumeParser.ts — corrected version

// Imports MUST come first
import { logger } from '../config/logger';
import { ResumeData } from '../config/types';
import { inferSkills } from './skillInferrer';
import {
  PDFParse,
  VerbosityLevel
} from 'pdf-parse';

import type {
  LoadParameters,
  TextResult
} from 'pdf-parse';

// Force CommonJS require and handle all export shapes
// eslint-disable-next-line @typescript-eslint/no-var-requires

// ----------------------------------------------------------
// SECTION 1 – PDF text extraction
// ...rest of your file unchanged

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 1 — PDF text extraction
// ─────────────────────────────────────────────────────────────────────────────

export async function extractTextFromPDF(
  buffer: Buffer
): Promise<string> {

  const loadParams: LoadParameters = {
    data: buffer,
    verbosity: VerbosityLevel.ERRORS
  };

  const parser = new PDFParse(loadParams);

  try {
    const result: TextResult = await parser.getText();

    if (!result?.text) {
      throw new Error('No text extracted from PDF');
    }

    return result.text;
  } finally {
    await parser.destroy();
  }
}

function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')           // normalise Windows line endings
    .replace(/\r/g, '\n')             // normalise old Mac line endings
    .replace(/\t/g, ' ')              // tabs to spaces
    .replace(/[^\x20-\x7E\n]/g, ' ') // strip non-printable/non-ASCII
    .replace(/ {3,}/g, '  ')          // collapse multiple spaces
    .replace(/\n{4,}/g, '\n\n\n')     // max 3 consecutive newlines
    .trim();
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 2 — Section detector
// Splits resume text into named sections for targeted extraction
// ─────────────────────────────────────────────────────────────────────────────

type SectionName =
  | 'header'
  | 'summary'
  | 'skills'
  | 'experience'
  | 'education'
  | 'projects'
  | 'certifications'
  | 'other';

interface ResumeSection {
  name:  SectionName;
  lines: string[];
  text:  string;
}

const SECTION_HEADERS: Record<SectionName, RegExp> = {
  header:         /^$/,   // placeholder — header is text before first section
  summary:        /^(summary|objective|career\s+objective|professional\s+summary|profile|about\s+me)\s*:?\s*$/i,
  skills:         /^(technical\s+skills?|skills?|core\s+competencies|technologies|tools?\s+&\s+technologies|tech\s+stack|areas\s+of\s+expertise)\s*:?\s*$/i,
  experience:     /^(work\s+experience|experience|employment|professional\s+experience|work\s+history|career\s+history)\s*:?\s*$/i,
  education:      /^(education|academic|qualification|academics?|educational\s+background)\s*:?\s*$/i,
  projects:       /^(projects?|personal\s+projects?|academic\s+projects?|portfolio|key\s+projects?|notable\s+projects?)\s*:?\s*$/i,
  certifications: /^(certifications?|certificates?|licenses?|credentials?|courses?|achievements?)\s*:?\s*$/i,
  other:          /^$/,   // placeholder
};

function detectSections(text: string): Map<SectionName, ResumeSection> {
  const lines    = text.split('\n');
  const sections = new Map<SectionName, ResumeSection>();
  let current: SectionName = 'header';
  let currentLines: string[] = [];

  function saveSection() {
    const existing = sections.get(current);
    const allLines = [...(existing?.lines ?? []), ...currentLines];
    sections.set(current, {
      name:  current,
      lines: allLines,
      text:  allLines.join('\n').trim(),
    });
  }

  for (const line of lines) {
    const trimmed = line.trim();

    // Check if this line is a section header
    let matched = false;
    for (const [sectionName, pattern] of Object.entries(SECTION_HEADERS)) {
      if (sectionName === 'header' || sectionName === 'other') continue;
      if (pattern.test(trimmed) && trimmed.length < 60) {
        saveSection();
        current      = sectionName as SectionName;
        currentLines = [];
        matched      = true;
        break;
      }
    }

    if (!matched) {
      currentLines.push(line);
    }
  }

  // Save the last section
  saveSection();

  return sections;
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 3 — Individual field extractors
// ─────────────────────────────────────────────────────────────────────────────

export function extractSkillsFromText(text: string, sections: Map<SectionName, ResumeSection>): string[] {
  const allSkills = new Set<string>();

  // Priority 1: Skills section — most reliable
  const skillsSection = sections.get('skills');
  if (skillsSection?.text) {
    // Split by common delimiters
    const items = skillsSection.text
      .split(/[,|•·\/\n\r]/)
      .map(s => s.trim())
      .filter(s => s.length > 1 && s.length < 40)
      .filter(s => !/^(technical|skills?|tools?|technologies|and|the|with|using)$/i.test(s));

    for (const item of items.slice(0, 30)) {
      allSkills.add(item);
    }
  }

  // Priority 2: Skill inferrer across full text (catches skills mentioned in experience)
  const inferred = inferSkills(text);
  for (const s of inferred) allSkills.add(s);

  // Priority 3: Scan experience section for technology mentions
  const expSection = sections.get('experience');
  if (expSection?.text) {
    const expInferred = inferSkills(expSection.text);
    for (const s of expInferred) allSkills.add(s);
  }

  return [...allSkills].slice(0, 25);
}

export function extractExperienceYears(text: string, sections: Map<SectionName, ResumeSection>): number {
  // Pattern 1: Explicit "X years of experience" statement
  const explicitPatterns = [
    /(\d+)\+?\s*years?\s+of\s+(?:professional\s+)?experience/gi,
    /(\d+)\+?\s*years?\s+(?:experience|exp)\b/gi,
    /experience\s+of\s+(\d+)\+?\s*years?/gi,
  ];

  for (const pattern of explicitPatterns) {
    const matches = [...text.matchAll(pattern)];
    if (matches.length) {
      const nums = matches.map(m => parseInt(m[1])).filter(n => n > 0 && n < 50);
      if (nums.length) return Math.max(...nums);
    }
  }

  // Pattern 2: Count date ranges in work history
  const expSection = sections.get('experience');
  const searchText = expSection?.text ?? text;

  const dateRangePattern = /\b(20\d{2}|19\d{2})\s*[-–—to]+\s*(20\d{2}|present|current|now|till\s+date)\b/gi;
  const ranges = [...searchText.matchAll(dateRangePattern)];

  if (ranges.length > 0) {
    const currentYear = new Date().getFullYear();
    let totalMonths   = 0;

    for (const match of ranges) {
      const startYear = parseInt(match[1]);
      const endStr    = match[2].toLowerCase();
      const endYear   = /present|current|now|till/.test(endStr) ? currentYear : parseInt(match[2]);

      if (startYear >= 1990 && endYear >= startYear && (endYear - startYear) < 30) {
        totalMonths += (endYear - startYear) * 12;
      }
    }

    if (totalMonths > 0) {
      return Math.min(Math.round(totalMonths / 12), 30);
    }
  }

  // Pattern 3: Graduation year heuristic
  const gradPattern = /(?:graduated|passed?\s+out|batch|class\s+of|year\s+of\s+passing)\s*[:\s]*\b(20\d{2}|19\d{2})\b/i;
  const gradMatch   = text.match(gradPattern);
  if (gradMatch?.[1]) {
    const gradYear = parseInt(gradMatch[1]);
    const exp      = new Date().getFullYear() - gradYear;
    if (exp >= 0 && exp <= 40) return exp;
  }

  return 0;
}

export function extractEducation(text: string, sections: Map<SectionName, ResumeSection>): string[] {
  const eduSection = sections.get('education');
  const searchText = eduSection?.text ?? text;
  const lines      = searchText.split('\n').map(l => l.trim()).filter(l => l.length > 3);
  const education  = new Set<string>();

  const degreeRegex = /\b(B\.?Tech|B\.?E\.?|M\.?Tech|B\.?Sc|M\.?Sc|BCA|MCA|MBA|B\.?Com|M\.?Com|BA|MA|PhD|Ph\.D|Bachelor|Master|Doctor|Diploma|HSC|SSC|12th|10th)\b/i;
  const instRegex   = /\b(university|college|institute|school|iit|nit|bits|vit|srm|anna|mumbai|delhi|bangalore|pune|iiit)\b/i;

  for (const line of lines) {
    if (line.length < 5 || line.length > 250) continue;
    if (degreeRegex.test(line) || instRegex.test(line)) {
      education.add(line);
    }
  }

  return [...education].slice(0, 6);
}

export function extractJobTitles(text: string, sections: Map<SectionName, ResumeSection>): string[] {
  const expSection = sections.get('experience');
  const searchText = expSection?.text ?? text;
  const titles     = new Set<string>();

  const patterns: RegExp[] = [
    /\b(software|web|full.?stack|frontend|back.?end|mobile|data|ml|ai|cloud|devops|platform|embedded|systems?)\s+engineer\b/gi,
    /\b(software|web|full.?stack|frontend|back.?end|mobile)\s+developer\b/gi,
    /\b(senior|junior|lead|staff|principal|associate|mid.?level|entry.?level)\s+(software|web)?\s*(engineer|developer)\b/gi,
    /\b(engineering|product|technical|delivery)\s+manager\b/gi,
    /\b(react|node|python|java|golang|php|ruby|angular|vue)\s+developer\b/gi,
    /\b(data\s+scientist|data\s+analyst|ml\s+engineer|ai\s+engineer)\b/gi,
    /\b(devops|sre|site\s+reliability)\s+engineer\b/gi,
    /\b(intern|trainee|graduate\s+engineer|fresher)\b/gi,
    /\b(tech\s+lead|architect|cto|vp\s+of\s+engineering)\b/gi,
  ];

  for (const pattern of patterns) {
    const matches = searchText.match(pattern) ?? [];
    for (const m of matches) titles.add(m.trim().toLowerCase());
  }

  return [...titles].slice(0, 8);
}

export function extractProjects(text: string, sections: Map<SectionName, ResumeSection>): string[] {
  const projSection = sections.get('projects');
  if (!projSection?.text) return [];

  const lines    = projSection.lines.map(l => l.trim()).filter(l => l.length > 5);
  const projects = new Set<string>();

  for (const line of lines) {
    // Skip lines that look like descriptions or bullet points
    if (line.startsWith('•') || line.startsWith('-') || line.startsWith('*')) continue;
    if (line.match(/^\d{4}/)) continue; // date line
    if (line.length > 150) continue;    // too long to be a title

    // Project name lines are usually 5-60 chars and don't start with verbs
    const verbStart = /^(developed|built|created|designed|implemented|worked|used|utilized|wrote|managed)/i;
    if (!verbStart.test(line) && line.length >= 5 && line.length <= 100) {
      projects.add(line);
    }

    if (projects.size >= 8) break;
  }

  return [...projects];
}

export function extractCertifications(text: string, sections: Map<SectionName, ResumeSection>): string[] {
  const certSection = sections.get('certifications');
  const searchText  = `${certSection?.text ?? ''}\n${text}`;
  const certs       = new Set<string>();

  const patterns: RegExp[] = [
    /AWS\s+(?:Certified|Solutions?\s+Architect|Developer|SysOps|DevOps|Cloud\s+Practitioner)[^\n]*/gi,
    /Google\s+(?:Cloud|Professional|Associate|Certified)[^\n]*/gi,
    /Microsoft\s+(?:Azure|Certified|MCP)[^\n]*/gi,
    /Oracle\s+Certified[^\n]*/gi,
    /Cisco\s+(?:CCNA|CCNP|Certified)[^\n]*/gi,
    /CompTIA\s+(?:A\+|Security\+|Network\+|Cloud\+)[^\n]*/gi,
    /(?:Certified\s+Kubernetes|CKA|CKAD|CKS)\b[^\n]*/gi,
    /Docker\s+Certified[^\n]*/gi,
    /(?:Meta|Facebook)\s+(?:Certified|Developer)[^\n]*/gi,
    /MongoDB\s+(?:Certified|Developer)[^\n]*/gi,
    /Coursera[^\n]*(?:Certificate|Certification)[^\n]*/gi,
    /(?:edX|Udemy|LinkedIn\s+Learning|Pluralsight|Udacity)[^\n]*/gi,
    /(?:NPTEL|GATE|IIT\s+Bombay|IIT)[^\n]*(?:course|certificate|certification)[^\n]*/gi,
  ];

  for (const pattern of patterns) {
    const matches = searchText.match(pattern) ?? [];
    for (const m of matches) {
      const clean = m.trim().slice(0, 120);
      if (clean.length > 5) certs.add(clean);
    }
  }

  return [...certs].slice(0, 10);
}

export function extractSummary(text: string, sections: Map<SectionName, ResumeSection>): string {
  // Priority 1: Dedicated summary section
  const summarySection = sections.get('summary');
  if (summarySection?.text && summarySection.text.length > 30) {
    return summarySection.text.slice(0, 400);
  }

  // Priority 2: First substantial paragraph (often below name/contact)
  const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  const paragraphs: string[] = [];
  let current = '';

  for (const line of lines.slice(0, 30)) {
    if (line.length === 0) {
      if (current.length > 60) paragraphs.push(current.trim());
      current = '';
    } else {
      current += ' ' + line;
    }
  }
  if (current.length > 60) paragraphs.push(current.trim());

  for (const para of paragraphs) {
    // Paragraph that looks like a summary (not just contact info or a heading)
    const hasLetter   = /[a-z]{5,}/i.test(para);
    const notContact  = !/^\s*[\d+\-()]+\s*$/.test(para); // not just phone
    const notEmail    = !para.match(/^[\w.]+@[\w.]+$/);
    const longEnough  = para.length > 80;

    if (hasLetter && notContact && notEmail && longEnough) {
      return para.slice(0, 400);
    }
  }

  return '';
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 4 — Master parse function
// ─────────────────────────────────────────────────────────────────────────────

export function parseResumeText(text: string): ResumeData {
  logger.info({ chars: text.length }, 'Parsing resume text');

  const sections = detectSections(text);

  logger.info({
    sectionsFound: [...sections.keys()],
  }, 'Resume sections detected');

  const data: ResumeData = {
    raw_text:         text,
    extracted_skills: extractSkillsFromText(text, sections),
    experience_years: extractExperienceYears(text, sections),
    education:        extractEducation(text, sections),
    job_titles:       extractJobTitles(text, sections),
    projects:         extractProjects(text, sections),
    certifications:   extractCertifications(text, sections),
    summary:          extractSummary(text, sections),
  };

  logger.info({
    skills:       data.extracted_skills.length,
    expYears:     data.experience_years,
    education:    data.education.length,
    jobTitles:    data.job_titles.length,
    projects:     data.projects.length,
    certifications: data.certifications.length,
    summaryLength:  data.summary.length,
  }, 'Resume parsing complete');

  return data;
}