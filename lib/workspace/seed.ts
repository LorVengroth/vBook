// Original demo curriculum from vBook.
export const DEFAULT_SEED_DATA = [
  {
    id: "subj-frontend",
    type: "folder",
    title: "Frontend (Next.js)",
    expanded: false,
    children: [
      {
        id: "fe-app-router",
        type: "page",
        title: "App Router vs Pages Router",
        titleColor: "#38bdf8",
        subtitle:
          "React Server Components, App Router conventions, and SSR/SSG",
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-fe-1",
            type: "text",
            fontSize: "16px",
            color: "#e2e8f0",
            content:
              "<b>Next.js App Router</b> uses React Server Components (RSC) by default. Server Components fetch data directly on the server without shipping extra client bundle code.",
          },
          {
            id: "blk-fe-2",
            type: "code",
            filename: "app/lessons/page.tsx",
            language: "typescript",
            code: `// Server Component in Next.js App Router\nexport default async function LessonsPage() {\n  const res = await fetch('https://api.devreview.local/topics', {\n    cache: 'no-store'\n  });\n  const topics = await res.json();\n\n  return (\n    <main className="p-6">\n      <h1 className="text-2xl font-bold">My Study Topics</h1>\n      <ul>\n        {topics.map((t: any) => <li key={t.id}>{t.title}</li>)}\n      </ul>\n    </main>\n  );\n}`,
          },
        ],
      },
      {
        id: "fe-ssr",
        type: "page",
        title: "Client Components & Hooks",
        titleColor: "#818cf8",
        subtitle: 'When to use "use client" vs Server Components',
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-fe-sub2",
            type: "text",
            fontSize: "16px",
            color: "#e2e8f0",
            content:
              'Mark a component with <code>"use client"</code> when using <code>useState</code>, <code>useEffect</code>, or interactive browser handlers.',
          },
        ],
      },
    ],
  },
  {
    id: "subj-backend",
    type: "folder",
    title: "Backend (Java & Spring Boot)",
    expanded: true,
    children: [
      {
        id: "be-microservices",
        type: "folder",
        title: "Microservice Architecture",
        expanded: true,
        children: [
          {
            id: "be-ms-eureka",
            type: "page",
            title: "Service Discovery & Registration (Eureka)",
            titleColor: "#818cf8",
            subtitle:
              "Dynamic service registry with Spring Cloud Netflix Eureka",
            updatedAt: "Today",
            blocks: [
              {
                id: "blk-eur-1",
                type: "text",
                fontSize: "16px",
                color: "#e2e8f0",
                content:
                  "<b>Why Eureka?</b> In microservices, instance IPs change dynamically across restarts and scaling events. <b>Eureka Server</b> acts as a registry where services register and discover peers by logical service ID.",
              },
              {
                id: "blk-eur-2",
                type: "text",
                fontSize: "16px",
                color: "#34d399",
                content:
                  "<ul><li><b>Eureka Server:</b> Central registry on port <code>8761</code>.</li><li><b>Eureka Client:</b> Services register and renew leases via heartbeats.</li><li><b>API Gateway:</b> Routes requests dynamically via <code>lb://SERVICE-NAME</code>.</li></ul>",
              },
              {
                id: "blk-eur-code",
                type: "code",
                filename: "EurekaServerApplication.java",
                language: "java",
                code: `package com.vengroth.eurekaserver;\n\nimport org.springframework.boot.SpringApplication;\nimport org.springframework.boot.autoconfigure.SpringBootApplication;\nimport org.springframework.cloud.netflix.eureka.server.EnableEurekaServer;\n\n@SpringBootApplication\n@EnableEurekaServer\npublic class EurekaServerApplication {\n    public static void main(String[] args) {\n        SpringApplication.run(EurekaServerApplication.class, args);\n        System.out.println("Eureka Discovery Server running on port 8761...");\n    }\n}`,
              },
            ],
          },
          {
            id: "be-ms-gateway",
            type: "page",
            title: "API Gateway (Spring Cloud)",
            titleColor: "#38bdf8",
            subtitle: "Single entry point, routing, rate limiting, and auth",
            updatedAt: "Today",
            blocks: [
              {
                id: "blk-gw-1",
                type: "text",
                fontSize: "16px",
                color: "#e2e8f0",
                content:
                  "Spring Cloud Gateway provides unified routing, path predicates, filters, and token validation in front of downstream microservices.",
              },
            ],
          },
        ],
      },
      {
        id: "be-monolith",
        type: "page",
        title: "MVC & Monolith vs Microservices",
        titleColor: "#e2e8f0",
        subtitle: "Layered Controller -> Service -> Repository architecture",
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-mono-1",
            type: "text",
            fontSize: "16px",
            color: "#e2e8f0",
            content:
              "Start with a clean <b>Modular Monolith</b> using Spring MVC layers before extracting independent microservices when domain boundaries and scaling justify it.",
          },
        ],
      },
    ],
  },
  {
    id: "subj-dsa",
    type: "folder",
    title: "Data Structures & Algorithms",
    expanded: false,
    children: [
      {
        id: "dsa-trees",
        type: "page",
        title: "Recursive Trees & DFS Traversal",
        titleColor: "#fbbf24",
        subtitle: "Trees, Graphs, Hash Tables, Heaps & Big-O Complexity",
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-dsa-1",
            type: "text",
            fontSize: "16px",
            color: "#e2e8f0",
            content:
              "<b>Recursive DFS:</b> Traverses nested folder and page nodes depth-first to render hierarchical study trees.",
          },
          {
            id: "blk-dsa-code",
            type: "code",
            filename: "TreeNodeTraversal.java",
            language: "java",
            code: `public class TreeNode {\n    String title;\n    List<TreeNode> children;\n\n    public void printTree(TreeNode node, int depth) {\n        if (node == null) return;\n        System.out.println("  ".repeat(depth) + "- " + node.title);\n        for (TreeNode child : node.children) {\n            printTree(child, depth + 1);\n        }\n    }\n}`,
          },
        ],
      },
    ],
  },
  {
    id: "subj-patterns",
    type: "folder",
    title: "Design Patterns",
    expanded: false,
    children: [
      {
        id: "dp-strategy",
        type: "page",
        title: "Strategy & Factory Patterns",
        titleColor: "#34d399",
        subtitle: "Creational, Structural, and Behavioral GoF Patterns",
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-dp-1",
            type: "text",
            fontSize: "16px",
            color: "#e2e8f0",
            content:
              "<b>Strategy Pattern:</b> Encapsulates swappable algorithms behind a shared interface so runtime behavior can change without modifying callers.",
          },
        ],
      },
    ],
  },
  {
    id: "subj-db",
    type: "folder",
    title: "Databases (SQL & NoSQL)",
    expanded: false,
    children: [
      {
        id: "db-recursive-cte",
        type: "page",
        title: "PostgreSQL Indexing & Recursive CTEs",
        titleColor: "#38bdf8",
        subtitle:
          "ACID Transactions, B-Tree/GIN Indexes, Normalization & Redis",
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-db-1",
            type: "code",
            filename: "recursive_cte_tree.sql",
            language: "sql",
            code: `WITH RECURSIVE subject_tree AS (\n    SELECT id, parent_id, title, 0 AS depth\n    FROM study_nodes\n    WHERE parent_id IS NULL\n  UNION ALL\n    SELECT c.id, c.parent_id, c.title, st.depth + 1\n    FROM study_nodes c\n    INNER JOIN subject_tree st ON c.parent_id = st.id\n)\nSELECT * FROM subject_tree ORDER BY depth, title;`,
          },
        ],
      },
    ],
  },
  {
    id: "subj-devops",
    type: "folder",
    title: "DevOps & Cloud Tools",
    expanded: false,
    children: [
      {
        id: "do-docker",
        type: "page",
        title: "Docker Volumes & Automated Backups",
        titleColor: "#818cf8",
        subtitle: "Multi-stage builds, named volumes, and pg_dump scripts",
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-doc-1",
            type: "text",
            fontSize: "16px",
            color: "#e2e8f0",
            content:
              "Use named <b>Docker Volumes</b> for database persistence and automate periodic dumps with <code>pg_dump</code>.",
          },
          {
            id: "blk-do-code",
            type: "code",
            filename: "backup_postgres.sh",
            language: "bash",
            code: `#!/bin/bash\nTIMESTAMP=$(date +"%Y-%m-%d_%H-%M")\nBACKUP_FILE="/backups/devreview_$TIMESTAMP.sql.gz"\ndocker exec postgres_db pg_dump -U postgres devreview | gzip > "$BACKUP_FILE"\necho "Backup created: $BACKUP_FILE"`,
          },
        ],
      },
    ],
  },
  {
    id: "subj-network",
    type: "folder",
    title: "Networking",
    expanded: false,
    children: [
      {
        id: "net-https",
        type: "page",
        title: "TLS Handshake & Reverse Proxy (Nginx)",
        titleColor: "#e2e8f0",
        subtitle: "OSI Model, TCP/IP, HTTP/HTTPS, DNS & Load Balancing",
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-net-1",
            type: "text",
            fontSize: "16px",
            color: "#e2e8f0",
            content:
              "Reverse proxies terminate TLS at the edge and distribute traffic across upstream application instances.",
          },
        ],
      },
    ],
  },
  {
    id: "subj-sec",
    type: "folder",
    title: "Web Security",
    expanded: false,
    children: [
      {
        id: "sec-jwt",
        type: "page",
        title: "JWT, OAuth2 & XSS/CSRF Protection",
        titleColor: "#34d399",
        subtitle: "Authentication flows and OWASP defense-in-depth",
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-sec-1",
            type: "text",
            fontSize: "16px",
            color: "#e2e8f0",
            content:
              "Prefer <code>HttpOnly; Secure; SameSite=Strict</code> cookies for sensitive session/refresh tokens and validate inputs server-side.",
          },
        ],
      },
    ],
  },
  {
    id: "subj-hacking",
    type: "folder",
    title: "Ethical Hacking",
    expanded: false,
    children: [
      {
        id: "hack-pentest",
        type: "page",
        title: "Penetration Testing Methodology",
        titleColor: "#f43f5e",
        subtitle:
          "Reconnaissance, Enumeration, Vulnerability Analysis & Hardening",
        updatedAt: "Today",
        blocks: [
          {
            id: "blk-hack-1",
            type: "text",
            fontSize: "16px",
            color: "#e2e8f0",
            content:
              "Follow authorized scope rules across reconnaissance, service enumeration, flaw verification, and remediation reporting.",
          },
        ],
      },
    ],
  },
];
