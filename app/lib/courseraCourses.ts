export interface VerifiedCourseraCourse {
  id: string;
  keywords: string[];
  courseTitle: string;
  provider: string;
  level: "Beginner" | "Intermediate" | "Beginner–Intermediate";
  duration?: string;
  accessType: "Free to Audit / Preview";
  matchReason: string;
  url: string;
  verifiedDate: string;
}

export interface CourseRecommendationResult {
  matched: boolean;
  course?: VerifiedCourseraCourse;
  fallbackSearchUrl: string;
}

/**
 * Curated, URL-verified catalogue of Coursera courses for common skill gaps.
 * Every URL in this catalogue was verified to return HTTP 200 on coursera.org/learn/*.
 */
export const VERIFIED_COURSERA_CATALOG: VerifiedCourseraCourse[] = [
  {
    id: "java",
    keywords: ["java", "core java", "java programming", "oop in java"],
    courseTitle: "Java Programming: Solving Problems with Software",
    provider: "Duke University",
    level: "Beginner",
    duration: "Self-paced (~4 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Builds core Java syntax, object-oriented programming, and problem-solving fundamentals.",
    url: "https://www.coursera.org/learn/java-programming",
    verifiedDate: "2026-12-26",
  },
  {
    id: "spring-boot",
    keywords: ["spring boot", "spring", "spring cloud", "java microservices"],
    courseTitle: "Building Scalable Java Microservices with Spring Boot and Spring Cloud",
    provider: "Google Cloud",
    level: "Intermediate",
    duration: "Self-paced (~2 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Covers building, configuring, and scaling backend services with Spring Boot and Spring Cloud.",
    url: "https://www.coursera.org/learn/java-microservices-spring-boot",
    verifiedDate: "2026-12-26",
  },
  {
    id: "react",
    keywords: ["react", "react.js", "reactjs", "react js"],
    courseTitle: "React Basics",
    provider: "Meta",
    level: "Beginner",
    duration: "Self-paced (~4 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Teaches reusable React components, props, state management, and interactive UI development.",
    url: "https://www.coursera.org/learn/react-basics",
    verifiedDate: "2026-12-26",
  },
  {
    id: "sql",
    keywords: ["sql", "mysql", "postgresql", "postgres", "relational databases", "database"],
    courseTitle: "SQL for Data Science",
    provider: "UC Davis",
    level: "Beginner",
    duration: "Self-paced (~4 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Covers SQL queries, filtering, joins, aggregations, and working with relational databases.",
    url: "https://www.coursera.org/learn/sql-for-data-science",
    verifiedDate: "2026-12-26",
  },
  {
    id: "python",
    keywords: ["python", "python 3", "python programming"],
    courseTitle: "Programming for Everybody (Getting Started with Python)",
    provider: "University of Michigan",
    level: "Beginner",
    duration: "Self-paced (~7 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Establishes Python fundamentals including variables, conditionals, loops, and functions.",
    url: "https://www.coursera.org/learn/python",
    verifiedDate: "2026-12-26",
  },
  {
    id: "javascript",
    keywords: ["javascript", "js", "es6", "ecmascript"],
    courseTitle: "Programming with JavaScript",
    provider: "Meta",
    level: "Beginner",
    duration: "Self-paced (~5 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Covers modern JavaScript syntax, functions, arrays, objects, DOM manipulation, and testing.",
    url: "https://www.coursera.org/learn/programming-with-javascript",
    verifiedDate: "2026-12-26",
  },
  {
    id: "rest-apis",
    keywords: ["rest api", "rest apis", "restful apis", "restful api", "api", "apis"],
    courseTitle: "APIs",
    provider: "Meta",
    level: "Intermediate",
    duration: "Self-paced (~4 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Teaches HTTP fundamentals, REST architecture, API design, serialization, and endpoint testing.",
    url: "https://www.coursera.org/learn/apis",
    verifiedDate: "2026-12-26",
  },
  {
    id: "git-github",
    keywords: ["git", "github", "git and github", "git/github", "version control"],
    courseTitle: "Getting Started with Git and GitHub",
    provider: "IBM",
    level: "Beginner",
    duration: "Self-paced (~2 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Covers Git repositories, branching, commits, pull requests, and collaborative GitHub workflows.",
    url: "https://www.coursera.org/learn/getting-started-with-git-and-github",
    verifiedDate: "2026-12-26",
  },
  {
    id: "nodejs",
    keywords: ["node", "node.js", "nodejs", "express", "express.js"],
    courseTitle: "Developing Back-End Apps with Node.js and Express",
    provider: "IBM",
    level: "Intermediate",
    duration: "Self-paced (~4 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Focuses on building server-side applications and RESTful endpoints with Node.js and Express.",
    url: "https://www.coursera.org/learn/developing-backend-apps-with-nodejs-and-express",
    verifiedDate: "2026-12-26",
  },
  {
    id: "aws",
    keywords: ["aws", "amazon web services", "cloud"],
    courseTitle: "AWS Cloud Technical Essentials",
    provider: "Amazon Web Services",
    level: "Beginner–Intermediate",
    duration: "Self-paced (~4 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Introduces core AWS compute, storage, networking, security, and database services.",
    url: "https://www.coursera.org/learn/aws-cloud-technical-essentials",
    verifiedDate: "2026-12-26",
  },
  {
    id: "machine-learning",
    keywords: ["machine learning", "ml", "supervised learning"],
    courseTitle: "Supervised Machine Learning: Regression and Classification",
    provider: "DeepLearning.AI & Stanford University",
    level: "Beginner–Intermediate",
    duration: "Self-paced (~3 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Teaches core machine learning models, gradient descent, regression, and classification.",
    url: "https://www.coursera.org/learn/machine-learning",
    verifiedDate: "2026-12-26",
  },
  {
    id: "html-css",
    keywords: ["html", "css", "html/css", "html5", "css3"],
    courseTitle: "HTML and CSS in Depth",
    provider: "Meta",
    level: "Beginner–Intermediate",
    duration: "Self-paced (~4 weeks)",
    accessType: "Free to Audit / Preview",
    matchReason: "Covers semantic HTML, responsive CSS layouts, Flexbox, Grid, and accessible web styling.",
    url: "https://www.coursera.org/learn/html-and-css-in-depth",
    verifiedDate: "2026-12-26",
  },
];

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches a missing skill against the verified Coursera catalogue.
 * Checks longer/more specific keywords first (e.g., "javascript" before "java",
 * "spring boot" before "spring") and falls back to a targeted Coursera catalog search URL.
 */
export function findCourseraRecommendation(skill: string): CourseRecommendationResult {
  const cleanSkill = skill.trim();
  const normalized = cleanSkill.toLowerCase();
  const fallbackSearchUrl = `https://www.coursera.org/courses?query=${encodeURIComponent(cleanSkill).replace(/%20/g, "+")}`;

  // Score keyword matches by longest matching keyword so "JavaScript" won't match "Java"
  let bestCourse: VerifiedCourseraCourse | undefined;
  let bestKeywordLen = 0;

  for (const course of VERIFIED_COURSERA_CATALOG) {
    for (const kw of course.keywords) {
      const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}([^a-z0-9]|$)`, "i");
      if (pattern.test(normalized) && kw.length > bestKeywordLen) {
        bestKeywordLen = kw.length;
        bestCourse = course;
      }
    }
  }

  if (bestCourse) {
    return {
      matched: true,
      course: bestCourse,
      fallbackSearchUrl,
    };
  }

  return {
    matched: false,
    fallbackSearchUrl,
  };
}
