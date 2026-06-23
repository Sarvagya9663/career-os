/**
 * Extracts tech skills from free-text job descriptions and
 * classifies the job domain from title / company / description.
 */

const SKILL_PATTERNS: [RegExp, string][] = [
  // Frontend
  [/\bReact(?:\.js)?\b/i, 'React'],
  [/\bNext\.js\b/i, 'Next.js'],
  [/\bVue(?:\.js)?\b/i, 'Vue.js'],
  [/\bAngular\b/i, 'Angular'],
  [/\bTypeScript\b/i, 'TypeScript'],
  [/\bJavaScript\b/i, 'JavaScript'],
  [/\bTailwind\b/i, 'Tailwind CSS'],
  [/\bSvelte\b/i, 'Svelte'],
  // Backend
  [/\bNode(?:\.js)?\b/i, 'Node.js'],
  [/\bExpress(?:\.js)?\b/i, 'Express'],
  [/\bFastAPI\b/i, 'FastAPI'],
  [/\bDjango\b/i, 'Django'],
  [/\bFlask\b/i, 'Flask'],
  [/\bSpring\b/i, 'Spring Boot'],
  [/\bRails\b/i, 'Ruby on Rails'],
  [/\bGraphQL\b/i, 'GraphQL'],
  [/\bREST\s*API/i, 'REST APIs'],
  // Languages
  [/\bPython\b/i, 'Python'],
  [/\bJava\b/i, 'Java'],
  [/\bGolang\b|\bGo\b/i, 'Go'],
  [/\bRust\b/i, 'Rust'],
  [/\bKotlin\b/i, 'Kotlin'],
  [/\bSwift\b/i, 'Swift'],
  [/\bScala\b/i, 'Scala'],
  [/\bRuby\b/i, 'Ruby'],
  // Cloud / DevOps
  [/\bAWS\b/i, 'AWS'],
  [/\bAzure\b/i, 'Azure'],
  [/\bGCP\b|Google Cloud/i, 'GCP'],
  [/\bDocker\b/i, 'Docker'],
  [/\bKubernetes\b|\bk8s\b/i, 'Kubernetes'],
  [/\bTerraform\b/i, 'Terraform'],
  [/\bCI\/CD\b/i, 'CI/CD'],
  [/\bGitHub\s*Actions/i, 'GitHub Actions'],
  [/\bJenkins\b/i, 'Jenkins'],
  // Data / AI
  [/\bPostgres(?:QL)?\b/i, 'PostgreSQL'],
  [/\bMySQL\b/i, 'MySQL'],
  [/\bMongoDB\b/i, 'MongoDB'],
  [/\bRedis\b/i, 'Redis'],
  [/\bElasticsearch\b/i, 'Elasticsearch'],
  [/\bKafka\b/i, 'Kafka'],
  [/\bPyTorch\b/i, 'PyTorch'],
  [/\bTensorFlow\b/i, 'TensorFlow'],
  [/\bMLOps\b/i, 'MLOps'],
  [/\bLLM\b/i, 'LLMs'],
  // Mobile
  [/\bReact\s*Native\b/i, 'React Native'],
  [/\bFlutter\b/i, 'Flutter'],
];

export function inferSkills(text: string): string[] {
  const found = new Set<string>();
  for (const [pattern, skill] of SKILL_PATTERNS) {
    if (pattern.test(text)) found.add(skill);
  }
  return [...found].slice(0, 10);
}

const DOMAIN_MAP: [RegExp, string][] = [
  [/payment|fintech|banking|finance|wallet|UPI/i, 'fintech'],
  [/ecommerce|e-commerce|commerce|retail|shop|delivery|grocery/i, 'ecommerce'],
  [/SaaS|B2B|enterprise|CRM|ERP/i, 'b2b-saas'],
  [/AI|ML|machine learning|LLM|NLP|generative/i, 'ai'],
  [/healthcare|health|medical|pharma|hospital/i, 'healthtech'],
  [/edtech|education|learning|school|tutor/i, 'edtech'],
  [/developer tool|DevTool|SDK|CLI|API platform|testing/i, 'developer-tools'],
  [/consulting|services|outsourc/i, 'consulting'],
  [/marketplace|platform|gig|freelance/i, 'marketplace'],
  [/gaming|game|esport/i, 'gaming'],
  [/infra|cloud|devops|platform engineering/i, 'infrastructure'],
];

export function inferDomain(title: string, company: string, desc: string): string {
  const text = `${title} ${company} ${desc}`;
  for (const [pattern, domain] of DOMAIN_MAP) {
    if (pattern.test(text)) return domain;
  }
  return 'tech';
}
