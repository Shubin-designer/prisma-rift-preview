import type { APIRoute } from 'astro';

export const prerender = true;

export const GET: APIRoute = () => new Response(`# Prisma Rift

Project: Prisma Rift
Publisher: Prisma Rift Studio
Owner and operator: PRISMA RIFT DEMO LIMITED
Contact: contact@prismarift.example

Technology: Astro, GSAP, Lenis
Language: English
`, {
  headers: { 'Content-Type': 'text/plain; charset=utf-8' },
});
