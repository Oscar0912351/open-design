import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface FixtureRecord {
  id: string;
  revision: number;
  kind: string;
  title: string;
  viewport: "desktop" | "mobile" | "unknown";
  width: number;
  height: number;
  alt: string;
  tags: string[];
  observation?: string;
  observedAt?: string;
  usage: "inspiration" | "reusable";
  componentRef?: string;
  source: {
    id: string;
    title: string;
    origin: string;
    owner: string;
    rights: "owned" | "licensed" | "internal-only" | "unknown";
    allowModelTransfer: boolean;
    reviewedAt: string;
  };
  cropPath: string;
  contextPath?: string;
  contextRect?: PixelRect;
}

interface FixtureManifest {
  catalogVersion: string;
  generatedAt: string;
  items: FixtureRecord[];
}

const FONT = "DejaVu Sans, Arial, Helvetica, sans-serif";

function svgWrap(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
}

function renderTopbarAsymmetric(w: number, h: number): string {
  // Primary CTA ("Start now") is clustered on the FAR LEFT right next to brand;
  // navigation links are pushed to the FAR RIGHT (clear visual asymmetry).
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#FFFFFF"/>
    <line x1="0" y1="${h - 1}" x2="${w}" y2="${h - 1}" stroke="#D8DBD6" stroke-width="2"/>
    <rect x="28" y="24" width="36" height="36" rx="8" fill="#192522"/>
    <circle cx="46" cy="42" r="8" fill="#F6F5F1"/>
    <text x="76" y="49" font-family="${FONT}" font-size="20" font-weight="700" fill="#192522">Northstar</text>
    <rect x="206" y="20" width="144" height="44" rx="8" fill="#075E58"/>
    <text x="278" y="48" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="700" fill="#FFFFFF">Start now</text>
    <text x="${w - 410}" y="48" font-family="${FONT}" font-size="16" fill="#475551">Overview</text>
    <text x="${w - 306}" y="48" font-family="${FONT}" font-size="16" fill="#475551">Docs</text>
    <text x="${w - 230}" y="48" font-family="${FONT}" font-size="16" fill="#475551">Pricing</text>
    <text x="${w - 134}" y="48" font-family="${FONT}" font-size="16" fill="#475551">Changelog</text>
    `,
  );
}

function renderTopbarBalanced(w: number, h: number): string {
  // Classic balanced split: brand on FAR LEFT, 4 nav links CENTERED,
  // primary CTA ("Start now") anchored on the FAR RIGHT.
  const cx = Math.round(w / 2);
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#FFFFFF"/>
    <line x1="0" y1="${h - 1}" x2="${w}" y2="${h - 1}" stroke="#D8DBD6" stroke-width="2"/>
    <rect x="28" y="24" width="36" height="36" rx="8" fill="#192522"/>
    <circle cx="46" cy="42" r="8" fill="#F6F5F1"/>
    <text x="76" y="49" font-family="${FONT}" font-size="20" font-weight="700" fill="#192522">Northstar</text>
    <text x="${cx - 190}" y="48" font-family="${FONT}" font-size="16" fill="#475551">Overview</text>
    <text x="${cx - 82}" y="48" font-family="${FONT}" font-size="16" fill="#475551">Docs</text>
    <text x="${cx - 4}" y="48" font-family="${FONT}" font-size="16" fill="#475551">Pricing</text>
    <text x="${cx + 94}" y="48" font-family="${FONT}" font-size="16" fill="#475551">Changelog</text>
    <rect x="${w - 172}" y="20" width="144" height="44" rx="8" fill="#075E58"/>
    <text x="${w - 100}" y="48" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="700" fill="#FFFFFF">Start now</text>
    `,
  );
}

function renderSidebar(w: number, h: number): string {
  const items = [
    { label: "Inbox", y: 124, active: true },
    { label: "Projects", y: 174, active: false },
    { label: "Reviews", y: 224, active: false },
    { label: "Releases", y: 274, active: false },
    { label: "Metrics", y: 368, active: false },
    { label: "Team", y: 418, active: false },
    { label: "Settings", y: 468, active: false },
  ];
  const rows = items
    .map((item) => {
      const bg = item.active
        ? `<rect x="16" y="${item.y - 28}" width="${w - 32}" height="40" rx="8" fill="#E3EFEA"/><rect x="16" y="${item.y - 20}" width="4" height="24" rx="2" fill="#075E58"/>`
        : "";
      const fill = item.active ? "#075E58" : "#30403C";
      const weight = item.active ? "700" : "500";
      return `${bg}<circle cx="38" cy="${item.y - 8}" r="6" fill="${fill}" opacity="0.85"/><text x="58" y="${item.y - 2}" font-family="${FONT}" font-size="16" font-weight="${weight}" fill="${fill}">${item.label}</text>`;
    })
    .join("");
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#F2F1EC"/>
    <line x1="${w - 1}" y1="0" x2="${w - 1}" y2="${h}" stroke="#D5D8D2" stroke-width="2"/>
    <rect x="20" y="24" width="32" height="32" rx="7" fill="#192522"/>
    <text x="64" y="46" font-family="${FONT}" font-size="18" font-weight="700" fill="#192522">Studio</text>
    <text x="24" y="84" font-family="${FONT}" font-size="12" font-weight="700" fill="#6F7B77">WORKSPACE</text>
    ${rows}
    <text x="24" y="330" font-family="${FONT}" font-size="12" font-weight="700" fill="#6F7B77">ORGANIZATION</text>
    <line x1="20" y1="${h - 86}" x2="${w - 20}" y2="${h - 86}" stroke="#D5D8D2" stroke-width="1"/>
    <circle cx="40" cy="${h - 46}" r="18" fill="#192522"/>
    <text x="40" y="${h - 41}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" fill="#F6F5F1">OM</text>
    <text x="68" y="${h - 50}" font-family="${FONT}" font-size="14" font-weight="700" fill="#192522">Oscar M.</text>
    <text x="68" y="${h - 32}" font-family="${FONT}" font-size="12" fill="#60706B">Curator</text>
    `,
  );
}

function renderTopHeader(w: number, h: number): string {
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#192522"/>
    <rect x="28" y="20" width="32" height="32" rx="6" fill="#F6F5F1"/>
    <text x="72" y="42" font-family="${FONT}" font-size="18" font-weight="700" fill="#F6F5F1">Harbor</text>
    <text x="220" y="42" font-family="${FONT}" font-size="15" fill="#C7D2CE">Product</text>
    <text x="320" y="42" font-family="${FONT}" font-size="15" fill="#C7D2CE">Customers</text>
    <text x="440" y="42" font-family="${FONT}" font-size="15" fill="#C7D2CE">Security</text>
    <text x="546" y="42" font-family="${FONT}" font-size="15" fill="#C7D2CE">Docs</text>
    <text x="${w - 240}" y="42" font-family="${FONT}" font-size="15" fill="#E6ECEA">Sign in</text>
    <rect x="${w - 160}" y="16" width="132" height="40" rx="6" fill="#0B7A72"/>
    <text x="${w - 94}" y="41" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="#FFFFFF">Get access</text>
    `,
  );
}

function renderMobileTabBar(w: number, h: number): string {
  const tabs = ["Explore", "Saved", "Compare", "Profile"];
  const col = w / tabs.length;
  const cells = tabs
    .map((label, i) => {
      const cx = Math.round(col * i + col / 2);
      const active = i === 0;
      const pill = active
        ? `<rect x="${cx - 32}" y="12" width="64" height="28" rx="14" fill="#E3EFEA"/>`
        : "";
      const fill = active ? "#075E58" : "#5A6965";
      return `${pill}<circle cx="${cx}" cy="26" r="6" fill="${fill}"/><text x="${cx}" y="60" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="${active ? "700" : "500"}" fill="${fill}">${label}</text>`;
    })
    .join("");
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#FFFFFF"/>
    <line x1="0" y1="1" x2="${w}" y2="1" stroke="#D8DBD6" stroke-width="2"/>
    ${cells}
    `,
  );
}

function renderCommandHeader(w: number, h: number): string {
  const cx = Math.round(w / 2);
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#F6F5F1"/>
    <line x1="0" y1="${h - 1}" x2="${w}" y2="${h - 1}" stroke="#D8DBD6" stroke-width="2"/>
    <text x="28" y="45" font-family="${FONT}" font-size="18" font-weight="700" fill="#192522">Ledger</text>
    <rect x="${cx - 220}" y="16" width="440" height="44" rx="10" fill="#FFFFFF" stroke="#C5CBC6" stroke-width="1.5"/>
    <circle cx="${cx - 196}" cy="38" r="7" fill="none" stroke="#60706B" stroke-width="2"/>
    <text x="${cx - 176}" y="43" font-family="${FONT}" font-size="15" fill="#6F7B77">Jump to command or document...</text>
    <rect x="${cx + 158}" y="25" width="46" height="26" rx="5" fill="#ECECE6"/>
    <text x="${cx + 181}" y="43" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="#475551">Cmd K</text>
    <circle cx="${w - 44}" cy="38" r="16" fill="#075E58"/>
    <text x="${w - 44}" y="43" text-anchor="middle" font-family="${FONT}" font-size="12" font-weight="700" fill="#FFFFFF">K</text>
    `,
  );
}

function renderBreadcrumbSwitcher(w: number, h: number): string {
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#FFFFFF"/>
    <line x1="0" y1="${h - 1}" x2="${w}" y2="${h - 1}" stroke="#DDE0DB" stroke-width="2"/>
    <text x="24" y="40" font-family="${FONT}" font-size="15" fill="#667570">Catalog  /  Navigation  /</text>
    <text x="220" y="40" font-family="${FONT}" font-size="15" font-weight="700" fill="#192522">Headers</text>
    <rect x="${w - 252}" y="14" width="228" height="40" rx="8" fill="#F0EFE9" stroke="#D5D8D2"/>
    <rect x="${w - 248}" y="18" width="72" height="32" rx="6" fill="#FFFFFF"/>
    <text x="${w - 212}" y="39" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" fill="#075E58">Grid</text>
    <text x="${w - 138}" y="39" text-anchor="middle" font-family="${FONT}" font-size="13" fill="#4D5C58">List</text>
    <text x="${w - 64}" y="39" text-anchor="middle" font-family="${FONT}" font-size="13" fill="#4D5C58">Sheet</text>
    `,
  );
}

function renderMobileDrawer(w: number, h: number): string {
  const links = ["Explore", "Navigation", "Heroes", "Pricing", "Empty states", "Curate", "Connect"];
  const rows = links
    .map((label, idx) => {
      const y = 132 + idx * 58;
      const active = idx === 1;
      const bg = active ? `<rect x="18" y="${y - 30}" width="${w - 36}" height="44" rx="8" fill="#E3EFEA"/>` : "";
      return `${bg}<text x="34" y="${y - 2}" font-family="${FONT}" font-size="17" font-weight="${active ? "700" : "500"}" fill="${active ? "#075E58" : "#192522"}">${label}</text>`;
    })
    .join("");
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#FFFFFF"/>
    <line x1="${w - 1}" y1="0" x2="${w - 1}" y2="${h}" stroke="#D5D8D2" stroke-width="2"/>
    <text x="24" y="48" font-family="${FONT}" font-size="20" font-weight="700" fill="#192522">Menu</text>
    <rect x="${w - 56}" y="24" width="32" height="32" rx="6" fill="#F2F1EC"/>
    <text x="${w - 40}" y="46" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="700" fill="#192522">X</text>
    <line x1="20" y1="76" x2="${w - 20}" y2="76" stroke="#E4E6E1"/>
    ${rows}
    <rect x="20" y="${h - 76}" width="${w - 40}" height="48" rx="8" fill="#075E58"/>
    <text x="${Math.round(w / 2)}" y="${h - 46}" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="#FFFFFF">Connect agent</text>
    `,
  );
}

function renderSplitHero(w: number, h: number): string {
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#F6F5F1"/>
    <rect x="64" y="84" width="142" height="30" rx="15" fill="#E3EFEA"/>
    <text x="135" y="104" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" fill="#075E58">CURATED LIBRARY</text>
    <text x="64" y="182" font-family="${FONT}" font-size="48" font-weight="700" fill="#192522">Design evidence</text>
    <text x="64" y="240" font-family="${FONT}" font-size="48" font-weight="700" fill="#192522">for coding agents.</text>
    <text x="64" y="296" font-family="${FONT}" font-size="19" fill="#4C5A56">Let agents inspect real layout patterns directly</text>
    <text x="64" y="326" font-family="${FONT}" font-size="19" fill="#4C5A56">before committing to a UI structure.</text>
    <rect x="64" y="370" width="180" height="52" rx="8" fill="#075E58"/>
    <text x="154" y="402" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="700" fill="#FFFFFF">Browse library</text>
    <rect x="260" y="370" width="164" height="52" rx="8" fill="#FFFFFF" stroke="#C5CBC6" stroke-width="1.5"/>
    <text x="342" y="402" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="600" fill="#192522">Read guide</text>

    <rect x="660" y="72" width="556" height="476" rx="12" fill="#FFFFFF" stroke="#D5D8D2" stroke-width="2"/>
    <rect x="688" y="102" width="240" height="196" rx="8" fill="#ECECE6"/>
    <rect x="948" y="102" width="240" height="196" rx="8" fill="#E3EFEA"/>
    <rect x="688" y="318" width="500" height="200" rx="8" fill="#192522"/>
    <rect x="716" y="352" width="200" height="18" rx="4" fill="#F6F5F1"/>
    <rect x="716" y="388" width="380" height="12" rx="4" fill="#7F928C"/>
    <rect x="716" y="414" width="320" height="12" rx="4" fill="#7F928C"/>
    <rect x="716" y="454" width="132" height="36" rx="6" fill="#0B7A72"/>
    `,
  );
}

function renderCenteredHero(w: number, h: number): string {
  const cx = Math.round(w / 2);
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#FFFFFF"/>
    <text x="${cx}" y="128" text-anchor="middle" font-family="${FONT}" font-size="52" font-weight="700" fill="#192522">Show the work clearly.</text>
    <text x="${cx}" y="178" text-anchor="middle" font-family="${FONT}" font-size="20" fill="#52605C">One visual index of vetted interface crops, ready for side-by-side review.</text>
    <rect x="${cx - 96}" y="212" width="192" height="50" rx="8" fill="#192522"/>
    <text x="${cx}" y="243" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="700" fill="#FFFFFF">Open catalog</text>
    <rect x="140" y="302" width="${w - 280}" height="196" rx="12" fill="#F6F5F1" stroke="#D5D8D2" stroke-width="2"/>
    <rect x="172" y="334" width="280" height="132" rx="8" fill="#FFFFFF" stroke="#DCE0DA"/>
    <rect x="480" y="334" width="280" height="132" rx="8" fill="#E3EFEA" stroke="#BFD6CE"/>
    <rect x="788" y="334" width="320" height="132" rx="8" fill="#FFFFFF" stroke="#DCE0DA"/>
    `,
  );
}

function renderMobileHero(w: number, h: number): string {
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#F6F5F1"/>
    <text x="24" y="72" font-family="${FONT}" font-size="34" font-weight="700" fill="#192522">Visual patterns</text>
    <text x="24" y="114" font-family="${FONT}" font-size="34" font-weight="700" fill="#192522">on demand.</text>
    <text x="24" y="156" font-family="${FONT}" font-size="16" fill="#4C5A56">Inspect vetted crops right from your</text>
    <text x="24" y="180" font-family="${FONT}" font-size="16" fill="#4C5A56">coding workflow.</text>
    <rect x="24" y="206" width="${w - 48}" height="48" rx="8" fill="#075E58"/>
    <text x="${Math.round(w / 2)}" y="236" text-anchor="middle" font-family="${FONT}" font-size="16" font-weight="700" fill="#FFFFFF">Start exploring</text>
    <rect x="24" y="280" width="${w - 48}" height="212" rx="10" fill="#FFFFFF" stroke="#D5D8D2" stroke-width="1.5"/>
    <rect x="44" y="304" width="${w - 88}" height="80" rx="6" fill="#E3EFEA"/>
    <rect x="44" y="400" width="${w - 150}" height="16" rx="4" fill="#192522"/>
    <rect x="44" y="428" width="${w - 108}" height="12" rx="4" fill="#8C9995"/>
    `,
  );
}

function renderPricingThreeTier(w: number, h: number): string {
  const tiers = [
    { name: "Starter", price: "$0", desc: "Local fixture sandbox", highlight: false },
    { name: "Team", price: "$39", desc: "Private curated library", highlight: true },
    { name: "Org", price: "$120", desc: "Custom SSO &amp; audit", highlight: false },
  ];
  const cardW = 340;
  const gap = 30;
  const startX = Math.round((w - (cardW * 3 + gap * 2)) / 2);
  const cards = tiers
    .map((tier, idx) => {
      const x = startX + idx * (cardW + gap);
      const fill = tier.highlight ? "#192522" : "#FFFFFF";
      const stroke = tier.highlight ? "#075E58" : "#D5D8D2";
      const fg = tier.highlight ? "#F6F5F1" : "#192522";
      const sub = tier.highlight ? "#B5C3BE" : "#5B6A66";
      const btnBg = tier.highlight ? "#0B7A72" : "#F2F1EC";
      const btnFg = tier.highlight ? "#FFFFFF" : "#192522";
      return `
        <rect x="${x}" y="108" width="${cardW}" height="412" rx="12" fill="${fill}" stroke="${stroke}" stroke-width="2"/>
        <text x="${x + 28}" y="156" font-family="${FONT}" font-size="20" font-weight="700" fill="${fg}">${tier.name}</text>
        <text x="${x + 28}" y="222" font-family="${FONT}" font-size="44" font-weight="700" fill="${fg}">${tier.price}</text>
        <text x="${x + 28}" y="256" font-family="${FONT}" font-size="15" fill="${sub}">${tier.desc}</text>
        <line x1="${x + 28}" y1="286" x2="${x + cardW - 28}" y2="286" stroke="${stroke}" opacity="0.5"/>
        <text x="${x + 28}" y="324" font-family="${FONT}" font-size="15" fill="${fg}">- Unlimited contact sheets</text>
        <text x="${x + 28}" y="358" font-family="${FONT}" font-size="15" fill="${fg}">- Full-page context view</text>
        <text x="${x + 28}" y="392" font-family="${FONT}" font-size="15" fill="${fg}">- Read-only MCP keys</text>
        <rect x="${x + 28}" y="440" width="${cardW - 56}" height="48" rx="8" fill="${btnBg}"/>
        <text x="${x + cardW / 2}" y="470" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="${btnFg}">Select ${tier.name}</text>
      `;
    })
    .join("");
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#F6F5F1"/>
    <text x="${Math.round(w / 2)}" y="66" text-anchor="middle" font-family="${FONT}" font-size="30" font-weight="700" fill="#192522">Simple, predictable tiers</text>
    ${cards}
    `,
  );
}

function renderPricingMobile(w: number, h: number): string {
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#F6F5F1"/>
    <text x="24" y="48" font-family="${FONT}" font-size="24" font-weight="700" fill="#192522">Plans</text>
    <rect x="24" y="72" width="${w - 48}" height="224" rx="10" fill="#192522"/>
    <text x="44" y="112" font-family="${FONT}" font-size="18" font-weight="700" fill="#F6F5F1">Team</text>
    <text x="44" y="158" font-family="${FONT}" font-size="34" font-weight="700" fill="#F6F5F1">$39 / mo</text>
    <text x="44" y="196" font-family="${FONT}" font-size="14" fill="#B5C3BE">Curated library + MCP access</text>
    <rect x="44" y="226" width="${w - 88}" height="44" rx="8" fill="#0B7A72"/>
    <text x="${Math.round(w / 2)}" y="254" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="#FFFFFF">Choose Team</text>

    <rect x="24" y="318" width="${w - 48}" height="248" rx="10" fill="#FFFFFF" stroke="#D5D8D2" stroke-width="1.5"/>
    <text x="44" y="358" font-family="${FONT}" font-size="18" font-weight="700" fill="#192522">Starter</text>
    <text x="44" y="404" font-family="${FONT}" font-size="34" font-weight="700" fill="#192522">$0 / mo</text>
    <text x="44" y="442" font-family="${FONT}" font-size="14" fill="#5B6A66">Local fixture prototyping</text>
    <rect x="44" y="492" width="${w - 88}" height="44" rx="8" fill="#F0EFE9"/>
    <text x="${Math.round(w / 2)}" y="520" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="#192522">Start free</text>
    `,
  );
}

function renderEmptyWorkspace(w: number, h: number): string {
  const cx = Math.round(w / 2);
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#FFFFFF"/>
    <rect x="2" y="2" width="${w - 4}" height="${h - 4}" rx="12" fill="none" stroke="#D5D8D2" stroke-width="2" stroke-dasharray="8 8"/>
    <rect x="${cx - 48}" y="58" width="96" height="72" rx="10" fill="#E3EFEA" stroke="#075E58" stroke-width="2"/>
    <rect x="${cx - 30}" y="76" width="60" height="12" rx="3" fill="#075E58"/>
    <rect x="${cx - 30}" y="98" width="40" height="10" rx="3" fill="#709D96"/>
    <text x="${cx}" y="182" text-anchor="middle" font-family="${FONT}" font-size="26" font-weight="700" fill="#192522">No elements published yet</text>
    <text x="${cx}" y="220" text-anchor="middle" font-family="${FONT}" font-size="16" fill="#5B6A66">Upload a permitted screenshot, crop one clear element, and review its rights.</text>
    <rect x="${cx - 170}" y="264" width="184" height="48" rx="8" fill="#075E58"/>
    <text x="${cx - 78}" y="294" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="#FFFFFF">Add the first element</text>
    <rect x="${cx + 28}" y="264" width="142" height="48" rx="8" fill="#F2F1EC"/>
    <text x="${cx + 99}" y="294" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="600" fill="#192522">Learn rules</text>
    `,
  );
}

function renderEmptyFiltered(w: number, h: number): string {
  const cx = Math.round(w / 2);
  return svgWrap(
    w,
    h,
    `
    <rect width="${w}" height="${h}" fill="#F6F5F1"/>
    <rect x="${cx - 140}" y="48" width="132" height="32" rx="16" fill="#FFFFFF" stroke="#C8CEC9"/>
    <text x="${cx - 74}" y="69" text-anchor="middle" font-family="${FONT}" font-size="13" fill="#30403C">kind: charts</text>
    <rect x="${cx + 8}" y="48" width="132" height="32" rx="16" fill="#FFFFFF" stroke="#C8CEC9"/>
    <text x="${cx + 74}" y="69" text-anchor="middle" font-family="${FONT}" font-size="13" fill="#30403C">viewport: mobile</text>
    <text x="${cx}" y="140" text-anchor="middle" font-family="${FONT}" font-size="24" font-weight="700" fill="#192522">No elements match these filters</text>
    <text x="${cx}" y="176" text-anchor="middle" font-family="${FONT}" font-size="15" fill="#5B6A66">No unrelated fallbacks are shown. Reset filters to browse the full catalog.</text>
    <rect x="${cx - 84}" y="216" width="168" height="46" rx="8" fill="#192522"/>
    <text x="${cx}" y="245" text-anchor="middle" font-family="${FONT}" font-size="15" font-weight="700" fill="#FFFFFF">Clear filters</text>
    `,
  );
}

async function renderPageContext(
  pageW: number,
  pageH: number,
  elementBuffer: Buffer,
  rect: PixelRect,
): Promise<Buffer> {
  // Neutral realistic page background with wireframed surrounding sections
  const bgSvg = svgWrap(
    pageW,
    pageH,
    `
    <rect width="${pageW}" height="${pageH}" fill="#ECECE6"/>
    <rect x="40" y="108" width="${Math.max(120, pageW - 80)}" height="180" rx="10" fill="#F8F8F5" stroke="#D8DBD6"/>
    <rect x="40" y="316" width="${Math.max(120, Math.round((pageW - 104) / 2))}" height="240" rx="10" fill="#F8F8F5" stroke="#D8DBD6"/>
    <rect x="${40 + Math.round((pageW - 104) / 2) + 24}" y="316" width="${Math.max(120, Math.round((pageW - 104) / 2))}" height="240" rx="10" fill="#F8F8F5" stroke="#D8DBD6"/>
    <rect x="40" y="584" width="${Math.max(120, pageW - 80)}" height="${Math.max(80, pageH - 624)}" rx="10" fill="#F8F8F5" stroke="#D8DBD6"/>
    `,
  );
  return sharp(Buffer.from(bgSvg))
    .composite([{ input: elementBuffer, left: rect.x, top: rect.y }])
    .png()
    .toBuffer();
}

interface BuiltItem {
  record: Omit<FixtureRecord, "cropPath" | "contextPath">;
  cropSvg: string;
  pageSize?: { width: number; height: number };
}

function buildCatalogSpec(swapBlindPair: boolean): BuiltItem[] {
  const sourceBase = {
    id: "src-open-design-fixtures",
    title: "Open Design Synthetic Visual Fixtures",
    origin: "internal://open-design/fixtures/v1",
    owner: "Open Design",
    rights: "owned" as const,
    allowModelTransfer: true,
    reviewedAt: "2026-12-13",
  };

  const blindSvgA = swapBlindPair
    ? renderTopbarBalanced(1200, 84)
    : renderTopbarAsymmetric(1200, 84);
  const blindSvgB = swapBlindPair
    ? renderTopbarAsymmetric(1200, 84)
    : renderTopbarBalanced(1200, 84);

  return [
    {
      record: {
        id: "el-nav-01",
        revision: 1,
        kind: "navigation",
        title: "Workspace sidebar",
        viewport: "desktop",
        width: 260,
        height: 820,
        alt: "Vertical workspace sidebar with grouped links, active accent rail, and user footer",
        tags: ["sidebar", "vertical", "workspace"],
        observation: "Two link groups separated by uppercase section labels with a left active rail.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 0, y: 0, width: 260, height: 820 },
      },
      cropSvg: renderSidebar(260, 820),
      pageSize: { width: 1440, height: 900 },
    },
    {
      record: {
        id: "el-nav-02",
        revision: 1,
        kind: "navigation",
        title: "Top header bar",
        viewport: "desktop",
        width: 1280,
        height: 72,
        alt: "Dark horizontal navigation bar with left brand, inline links, and right action button",
        tags: ["header", "dark", "horizontal"],
        observation: "High-contrast dark header pairing quiet text links with a single petrol action.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 80, y: 0, width: 1280, height: 72 },
      },
      cropSvg: renderTopHeader(1280, 72),
      pageSize: { width: 1440, height: 900 },
    },
    {
      record: {
        id: "el-nav-03",
        revision: 1,
        kind: "navigation",
        title: "Mobile tab bar",
        viewport: "mobile",
        width: 390,
        height: 78,
        alt: "Four-tab mobile bottom bar with pill highlight on the active tab",
        tags: ["mobile", "tabs", "bottom-bar"],
        observation: "Four evenly spaced destinations with a soft active pill around the icon.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 0, y: 766, width: 390, height: 78 },
      },
      cropSvg: renderMobileTabBar(390, 78),
      pageSize: { width: 390, height: 844 },
    },
    {
      // Blind vision pair item A: intentionally neutral metadata; visual difference only in pixels
      record: {
        id: "el-nav-04",
        revision: 1,
        kind: "navigation",
        title: "Application bar variant A",
        viewport: "desktop",
        width: 1200,
        height: 84,
        alt: "Horizontal application navigation bar with brand mark, links, and primary button",
        tags: ["navigation", "header", "topbar"],
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 120, y: 0, width: 1200, height: 84 },
      },
      cropSvg: blindSvgA,
      pageSize: { width: 1440, height: 900 },
    },
    {
      // Blind vision pair item B: intentionally neutral metadata; visual difference only in pixels
      record: {
        id: "el-nav-05",
        revision: 1,
        kind: "navigation",
        title: "Application bar variant B",
        viewport: "desktop",
        width: 1200,
        height: 84,
        alt: "Horizontal application navigation bar with brand mark, links, and primary button",
        tags: ["navigation", "header", "topbar"],
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 120, y: 0, width: 1200, height: 84 },
      },
      cropSvg: blindSvgB,
      pageSize: { width: 1440, height: 900 },
    },
    {
      record: {
        id: "el-nav-06",
        revision: 1,
        kind: "navigation",
        title: "Command palette header",
        viewport: "desktop",
        width: 1120,
        height: 76,
        alt: "Application header with centered search input showing keyboard shortcut badge",
        tags: ["command", "search", "header"],
        observation: "Replaces traditional nav links with a single centered command trigger.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
      },
      cropSvg: renderCommandHeader(1120, 76),
    },
    {
      record: {
        id: "el-nav-07",
        revision: 1,
        kind: "navigation",
        title: "Breadcrumb and view switcher",
        viewport: "desktop",
        width: 1080,
        height: 68,
        alt: "Secondary sub-navigation bar pairing path breadcrumbs on the left with a segmented view toggle on the right",
        tags: ["breadcrumb", "segmented", "subnav"],
        observation: "Separates hierarchy orientation on the left from display mode toggles on the right.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 180, y: 72, width: 1080, height: 68 },
      },
      cropSvg: renderBreadcrumbSwitcher(1080, 68),
      pageSize: { width: 1440, height: 900 },
    },
    {
      record: {
        id: "el-nav-08",
        revision: 1,
        kind: "navigation",
        title: "Mobile drawer menu",
        viewport: "mobile",
        width: 320,
        height: 740,
        alt: "Tall mobile slide-over navigation drawer with stacked destinations and bottom primary action",
        tags: ["mobile", "drawer", "vertical"],
        observation: "Single-column stacked destinations with full-width bottom action button.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 0, y: 0, width: 320, height: 740 },
      },
      cropSvg: renderMobileDrawer(320, 740),
      pageSize: { width: 390, height: 844 },
    },
    {
      record: {
        id: "el-hero-01",
        revision: 1,
        kind: "hero",
        title: "Split product hero",
        viewport: "desktop",
        width: 1280,
        height: 620,
        alt: "Two-column hero with left-aligned headline and buttons next to a structured right product card",
        tags: ["hero", "split", "landing"],
        observation: "Balances editorial left copy with a concrete right-hand interface preview.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 80, y: 72, width: 1280, height: 620 },
      },
      cropSvg: renderSplitHero(1280, 620),
      pageSize: { width: 1440, height: 1100 },
    },
    {
      record: {
        id: "el-hero-02",
        revision: 1,
        kind: "hero",
        title: "Centered editorial hero",
        viewport: "desktop",
        width: 1280,
        height: 540,
        alt: "Centered headline and single button stacked above a three-card product strip",
        tags: ["hero", "centered", "editorial"],
        observation: "Single focal CTA above a wide horizontal preview container.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 80, y: 72, width: 1280, height: 540 },
      },
      cropSvg: renderCenteredHero(1280, 540),
      pageSize: { width: 1440, height: 1100 },
    },
    {
      record: {
        id: "el-hero-03",
        revision: 1,
        kind: "hero",
        title: "Mobile compact hero",
        viewport: "mobile",
        width: 390,
        height: 520,
        alt: "Stacked mobile hero with headline, full-width primary button, and single preview card",
        tags: ["hero", "mobile", "stacked"],
        observation: "Keeps headline, single action, and first visual preview visible on a small viewport.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
      },
      cropSvg: renderMobileHero(390, 520),
    },
    {
      record: {
        id: "el-price-01",
        revision: 1,
        kind: "pricing",
        title: "Three-tier comparison",
        viewport: "desktop",
        width: 1200,
        height: 560,
        alt: "Three side-by-side pricing cards with dark elevated middle tier",
        tags: ["pricing", "tiers", "comparison"],
        observation: "Uses dark surface inversion on the middle tier instead of decorative badges.",
        observedAt: "2026-12-13",
        usage: "reusable",
        componentRef: "repo://open-design-kit/src/PricingComparison.tsx",
        source: sourceBase,
        contextRect: { x: 120, y: 120, width: 1200, height: 560 },
      },
      cropSvg: renderPricingThreeTier(1200, 560),
      pageSize: { width: 1440, height: 1100 },
    },
    {
      record: {
        id: "el-price-02",
        revision: 1,
        kind: "pricing",
        title: "Compact plan cards",
        viewport: "mobile",
        width: 390,
        height: 600,
        alt: "Vertically stacked mobile pricing cards with primary tier first",
        tags: ["pricing", "mobile", "cards"],
        observation: "Places the recommended tier first on mobile so it does not sit below the fold.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
        contextRect: { x: 0, y: 96, width: 390, height: 600 },
      },
      cropSvg: renderPricingMobile(390, 600),
      pageSize: { width: 390, height: 920 },
    },
    {
      record: {
        id: "el-empty-01",
        revision: 1,
        kind: "empty-state",
        title: "First-run workspace empty state",
        viewport: "desktop",
        width: 760,
        height: 420,
        alt: "Dashed-border empty workspace panel with geometric icon, headline, and two actions",
        tags: ["empty-state", "onboarding", "first-run"],
        observation: "Pairs one clear creation CTA with a quieter secondary documentation action.",
        observedAt: "2026-12-13",
        usage: "reusable",
        componentRef: "repo://open-design-kit/src/EmptyWorkspace.tsx",
        source: sourceBase,
        contextRect: { x: 340, y: 200, width: 760, height: 420 },
      },
      cropSvg: renderEmptyWorkspace(760, 420),
      pageSize: { width: 1440, height: 900 },
    },
    {
      record: {
        id: "el-empty-02",
        revision: 1,
        kind: "empty-state",
        title: "Filtered zero-results state",
        viewport: "desktop",
        width: 720,
        height: 340,
        alt: "Centered zero-results panel showing active filter pills and a single clear-filters button",
        tags: ["empty-state", "filters", "search"],
        observation: "Surfaces active filter pills directly above the reset action with no unrelated items.",
        observedAt: "2026-12-13",
        usage: "inspiration",
        source: sourceBase,
      },
      cropSvg: renderEmptyFiltered(720, 340),
    },
  ];
}

async function writeCatalog(
  rootDir: string,
  subDir: string,
  manifestName: string,
  catalogVersion: string,
  swapBlindPair: boolean,
): Promise<void> {
  const visualDir = path.join(rootDir, subDir);
  const contextDir = path.join(visualDir, "context");
  await fs.mkdir(contextDir, { recursive: true });

  const specs = buildCatalogSpec(swapBlindPair);
  const items: FixtureRecord[] = [];

  for (const spec of specs) {
    const cropRel = `${subDir}/${spec.record.id}.png`;
    const cropAbs = path.join(rootDir, cropRel);
    const cropBuffer = await sharp(Buffer.from(spec.cropSvg)).png().toBuffer();
    await fs.writeFile(cropAbs, cropBuffer);

    let contextRel: string | undefined;
    if (spec.pageSize && spec.record.contextRect) {
      contextRel = `${subDir}/context/${spec.record.id}-page.png`;
      const contextAbs = path.join(rootDir, contextRel);
      const contextBuffer = await renderPageContext(
        spec.pageSize.width,
        spec.pageSize.height,
        cropBuffer,
        spec.record.contextRect,
      );
      await fs.writeFile(contextAbs, contextBuffer);
    }

    const item: FixtureRecord = {
      ...spec.record,
      cropPath: cropRel,
      ...(contextRel ? { contextPath: contextRel } : {}),
    };
    items.push(item);
  }

  const manifest: FixtureManifest = {
    catalogVersion,
    generatedAt: "2026-12-13T00:00:00.000Z",
    items,
  };

  await fs.writeFile(
    path.join(rootDir, manifestName),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );
}

async function main(): Promise<void> {
  const fixturesRoot = path.resolve(import.meta.dirname, "../fixtures");
  await writeCatalog(fixturesRoot, "visual", "manifest.json", "fixtures-v1-a", false);
  await writeCatalog(fixturesRoot, "visual-swapped", "manifest-swapped.json", "fixtures-v1-b", true);
  console.log("Generated visual fixtures (default + swapped blind-test catalog).");
}

await main();
