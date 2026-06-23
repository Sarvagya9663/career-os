export interface JobPosting {
  id:              string;
  external_id:     string;
  source:          'linkedin' | 'naukri' | 'wellfound' | 'jsearch' | 'greenhouse' | 'lever';
  title:           string;
  company:         string;
  company_logo?:   string;
  location:        string;
  job_type:        string;
  salary_min?:     number;
  salary_max?:     number;
  salary_currency: string;
  description?:    string;
  skills_required: string[];
  apply_url?:      string;
  posted_at?:      string;
  fetched_at:      string;
  is_active:       boolean;
  domain?:         string;
  company_size?:   string;
}

export interface JobAnalysis {
  id:               string;
  job_id:           string;
  user_id:          string;
  match_score:      number;
  callback_prob:    number;
  ai_analysis?:     string;
  ai_projects?:     ProjectIdea[];
  ai_connections?:  LinkedInConnection[];
  callback_factors?:CallbackFactors;
  created_at:       string;
  updated_at:       string;
}

export interface ProjectIdea {
  name:   string;
  desc:   string;
  stack:  string[];
  impact: string;
}

export interface LinkedInConnection {
  name:    string;
  initials:string;
  role:    string;
  mutual:  number;
  why:     string;
}

export interface CallbackFactors {
  skill_overlap:    number;
  experience_fit:   number;
  location_match:   number;
  company_activity: number;
  seniority_fit:    number;
  tips:             string;
}

export interface UserProfile {
  id:            string;
  name:          string;
  email?:        string;
  role:          string;
  experience:    number;
  skills:        string[];
  location:      string;
  salary_expect?: string;
  github_url?:   string;
  profile_score: number;
}

export interface MarketStat {
  stat_date:   string;
  total_jobs:  number;
  new_jobs:    number;
  remote_jobs: number;
  top_skills:  Record<string, number>;
  salary_dist: Record<string, number>;
}

export interface ScanLog {
  id:          string;
  source:      string;
  status:      'success' | 'error' | 'partial';
  jobs_found:  number;
  jobs_new:    number;
  error_msg?:  string;
  duration_ms: number;
  scanned_at:  string;
}

export interface RawJobListing {
  external_id:      string;
  source:           JobPosting['source'];
  title:            string;
  company:          string;
  company_logo?:    string;
  location:         string;
  job_type:         string;
  salary_min?:      number;
  salary_max?:      number;
  salary_currency?: string;
  description?:     string;
  skills_required:  string[];
  apply_url?:       string;
  posted_at?:       string;
  domain?:          string;
  company_size?:    string;
}

// ─── Feed & Ranking types ────────────────────────────────────────────────────

export interface ScoreBreakdown {
  base_match:       number;   // raw skill overlap %
  skill_bonus:      number;   // bonus for deep skill matches
  recency_bonus:    number;   // bonus for fresh postings
  remote_bonus:     number;   // bonus if remote matches preference
  title_bonus:      number;   // bonus for title keyword match
  company_bonus:    number;   // bonus for actively hiring companies
  experience_bonus: number;   // bonus for experience fit
  age_penalty:      number;   // penalty for old jobs
  overlap_penalty:  number;   // penalty for low skill overlap
}

export interface WhyMatch {
  reasons:  string[];   // positive signals e.g. "5 of 6 required skills match"
  warnings: string[];   // weak signals e.g. "Missing: Docker, Kubernetes"
  verdict:  'strong' | 'good' | 'partial' | 'weak';
}

export interface ScoredJob extends JobPosting {
  match_score:      number;
  callback_prob:    number;
  freshness_score:  number;
  total_score:      number;
  score_breakdown:  ScoreBreakdown;
  why_match:        WhyMatch;
  hours_old:        number;
  is_new:           boolean;
  dedupe_key:       string;
}

export interface FeedSection {
  section:      string;
  title:        string;
  subtitle:     string;
  jobs:         ScoredJob[];
  generated_at: string;
}

// ─── Resume Intelligence Types ───────────────────────────────────────────────

export interface ResumeData {
  raw_text:          string;
  extracted_skills:  string[];
  experience_years:  number;
  education:         string[];
  job_titles:        string[];
  projects:          string[];
  certifications:    string[];
  summary:           string;
}

export interface ResumeScores {
  overall_score:      number;   // 0-100 weighted composite
  market_fit_score:   number;   // how well skills match market demand
  completeness_score: number;   // how complete the resume sections are
  keyword_score:      number;   // how many in-demand keywords are present
}

export interface ResumeAnalysis {
  id:                 string;
  user_id:            string;
  created_at:         string;
  updated_at:         string;
  raw_text:           string;
  file_name:          string;
  file_size_bytes:    number;
  extracted_skills:   string[];
  experience_years:   number;
  education:          string[];
  job_titles:         string[];
  projects:           string[];
  certifications:     string[];
  summary:            string;
  overall_score:      number;
  market_fit_score:   number;
  completeness_score: number;
  keyword_score:      number;
  strengths:          string[];
  weaknesses:         string[];
  missing_skills:     string[];
  improvements:       string[];
  ai_summary:         string;
  ai_generated:       boolean;
  market_alignment:   Record<string, any>;
  top_matching_jobs:  string[];
  status:             'pending' | 'processing' | 'complete' | 'error';
  error_message?:     string;
}

export interface ResumeJobMatch {
  id:                  string;
  resume_analysis_id:  string;
  user_id:             string;
  job_id:              string;
  created_at:          string;
  match_score:         number;
  match_keywords:      string[];
  missing_keywords:    string[];
  suggestions:         string[];
  rewrite_tips:        string;
  ai_generated:        boolean;
}

export interface ResumeUploadResponse {
  message:          string;
  analysis_id:      string;
  extracted_skills: string[];
  experience_years: number;
  job_titles:       string[];
  summary:          string;
  education:        string[];
  scores:           ResumeScores;
}