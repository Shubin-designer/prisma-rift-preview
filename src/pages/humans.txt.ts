import type { APIRoute } from 'astro';

export const prerender = true;

export const GET: APIRoute = () => new Response(`# Prisma Rift

Project: Prisma Rift
Publisher: Guardians of Chain
Owner and operator: NUOPLAYM LIMITED
Contact: info@guardiansofchain.com

Technology: Astro, GSAP, Lenis
Language: English
`, {
  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
});
