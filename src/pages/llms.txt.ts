import type { APIRoute } from 'astro';

export const prerender = true;

export const GET: APIRoute = ({ site }) => {
  const origin = site ?? new URL('https://prismarift.com');
  const page = (fragment = '') => new URL(`/${fragment}`, origin).href;
  const text = `# Prisma Rift

> Prisma Rift is a tactical 1v1 strategy card battler set across the shattered world of Aethra.

## Key information

- Players command a Champion and build a deck of units, spells, abilities, and relics.
- The world is shaped by four Chromas: Volt Dynasty, Ember Legion, Nova Conclave, and Static Choir.
- Game modes include ranked PvP duels and practice battles; Dungeon mode is planned.
- The game and playtest details are presented on the official website.

## Official sections

- [Homepage](${page()})
- [How it plays](${page('#game')})
- [Game modes](${page('#game-modes')})
- [FAQ](${page('#faq-title')})
- [Contact](${page('#support')})

## Contact

- Email: contact@prismarift.example
`;

  return new Response(text, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
