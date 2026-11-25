// ─────────────────────────────────────────────────────────────
//  The personalization for the main website lives in this one file.
//  The intro screen, the MacBook window, the iPhone lock screen
//  and the full portfolio all read from here.
// ─────────────────────────────────────────────────────────────

export const site = {
  name: 'neptt9ne',
  // Short handle shown in the window title bar and the menu bar on the MacBook.
  domain: 'neptune.dev',
  role: 'Software, Website, and Indie Game Developer',
  tagline: 'from pixel to production',
  location: 'Earth, Milky Way',
  // Contact: set `email`, `discord`, or both (leave one out and it's simply hidden).
  // The Discord button links to the "Discord" entry in `links` below.
  discord: 'neptt9ne',

  // Intro screen (the first thing visitors see).
  intro: {
    eyebrow: 'Developer Portfolio',
    title: 'neptt9ne',
    subtitle: 'Software · Web · Game Development',
  },

  links: [
    { label: 'GitHub', url: 'https://github.com/celestialkendall' },
    { label: 'Discord', url: 'https://discord.com/users/1070190116347330652' },
    { label: 'Tiktok', url: 'https://tiktok.com/@ulmeyke' },
  ],

  about: [
    "I'm a teenage solo indie developer who loves building software, websites, and bringing ideas to life. I enjoy figuring out how things work, experimenting with new technologies, and turning random ideas into projects people can actually use.",
    'I mostly work with TypeScript, React, Node.js, and WebGL, constantly learning, improving, and building things on my own.',
  ],

  projects: [
    {
      title: 'Orbit',
      year: '2026',
      description: 'A real-time collaborative whiteboard with offline sync and a CRDT-based document model.',
      tags: ['TypeScript', 'React', 'WebSockets'],
      url: '#',
    },
    {
      title: 'Nebula CLI',
      year: '2025',
      description: 'A developer tool that scaffolds, tests and deploys services with a single command.',
      tags: ['Go', 'Docker', 'CI/CD'],
      url: '#',
    },
    {
      title: 'Starfield',
      year: '2025',
      description: 'A WebGL playground for procedural space scenes, running at 120fps on mobile.',
      tags: ['Three.js', 'GLSL', 'Vite'],
      url: '#',
    },
    {
      title: 'Ledger',
      year: '2024',
      description: 'A privacy-first budgeting app with end-to-end encrypted sync between devices.',
      tags: ['Swift', 'SwiftUI', 'CloudKit'],
      url: '#',
    },
  ],

  // Leave this empty to hide the Experience section. Add entries like:
  // { role: 'Game Developer', org: 'Studio Name', period: '2026 — Now', text: 'What you did there.' },
  experience: [],

  skills: {
  Languages: ['JavaScript', 'TypeScript', 'Python', 'C++', 'C#', 'Java', 'Swift', 'Lua', 'HTML'],
  Frontend: ['React', 'Next.js', 'Three.js'],
  Backend: ['Node.js', 'AWS'],
  GameDev: ['Unreal Engine', 'Unity'],
  Tools: ['Figma'],
  },
};
