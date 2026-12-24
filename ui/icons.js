// The signs on the keys: 24 points across, a line of 2, round at its ends.
const paths = {
  book: "M12 6.500C10 5 7 4.600 4 5v13.500c3-.4 6 0 8 1.500 2-1.500 5-1.900 8-1.500V5c-3-.4-6 0-8 1.500zM12 6.500V20", bulb: "M9.500 18.500h5M10.500 21h3M12 3.500a6 6 0 0 0-3.600 10.800c.8.700 1.100 1.300 1.100 2.200h5c0-.9.300-1.500 1.100-2.200A6 6 0 0 0 12 3.500z", quick: "M13 3.500 5.500 13.500H12L11 20.500l7.500-10H12z", eye: "M3 12c2.400-4.300 5.400-6.200 9-6.200s6.600 1.900 9 6.200c-2.400 4.300-5.400 6.200-9 6.200S5.400 16.300 3 12zM12 14.800a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600z", climb: "M4 19.500h4.500V15H13v-4.500h4.500V6H20M4 19.500V17M17 3l3 3-3 3", pair: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c.5-3 2.300-4.500 5-4.500S12.500 16 13 19M13.500 15c.7-.4 1.500-.5 2.500-.5 2.700 0 4.500 1.500 5 4.500",
  back: "M14.5 5 8 12l6.5 7", close: "M6.5 6.5l11 11M17.5 6.5l-11 11", anew: "M5 12a7 7 0 1 0 2.200-5.100L5 9M5 4v5h5", undo: "M8.5 5 4.5 9l4 4M5 9h9a5.2 5.2 0 0 1 0 10.4H9",
  more: "M5.5 12h.01M12 12h.01M18.5 12h.01", settings: "M4 7.5h9M17.5 7.5H20M4 16.5h2.5M11 16.5h9M15.2 5.2v4.6M8.8 14.2v4.6",
  loud: "M4.5 9.6v4.8h3.2L12 18V6L7.7 9.6zM15.4 9.2a4 4 0 0 1 0 5.6M17.9 6.7a7.6 7.6 0 0 1 0 10.6", quiet: "M4.5 9.6v4.8h3.2L12 18V6L7.7 9.6zM16 9.8l4.4 4.4M20.4 9.8 16 14.2",
  hand: "M12 20.5c4.4 0 6.5-2.6 6.5-6V8.8a1.4 1.4 0 0 0-2.8 0v2.4V5.9a1.4 1.4 0 0 0-2.8 0v4.8V4.8a1.4 1.4 0 0 0-2.8 0v6V7a1.4 1.4 0 0 0-2.8 0v7.2L5.6 12a1.5 1.5 0 0 0-2 2.2c2.6 3.8 4.4 6.3 8.4 6.3z",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1.2-1.2", person: "M12 12a3.8 3.8 0 1 0 0-7.6A3.8 3.8 0 0 0 12 12zM4.8 20c.7-3.6 3.6-5.4 7.2-5.4s6.500 1.800 7.200 5.400",
  door: "M6 20V4.500h12V20M3.500 20h17M14.500 12.500h.01", rank: "M5 20v-6.500h4.300V20M9.300 20V6h5.400v14M14.700 20v-9H19v9M3.500 20h17", list: "M5 5h6v6H5zM5 14.500h6V20H5zM14.500 6.500H20M14.500 9.500H18M14.500 16H20M14.500 19H18",
  day: "M5 6.500h14V20H5zM5 10.500h14M8.500 4v4M15.500 4v4", say: "M4.500 5.500h15v10.500H11L7 19.500V16H4.500z", trash: "M5 7h14M9.500 7V4.500h5V7M7 7l.8 13h8.400L17 7M10.500 10.500v6M13.500 10.500v6", next: "M9.500 5l6.500 7-6.500 7", copy: "M9 9h10.500v11H9zM15 9V4.500H4.500V15.500H9", choose: "M8.200 12a3.700 3.700 0 1 0 0-7.400 3.700 3.700 0 0 0 0 7.400zM15.800 19.500a3.700 3.700 0 1 0 0-7.400 3.700 3.700 0 0 0 0 7.400z",
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("class", "icon"); svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", paths[name] ?? "");
  if (name === "more") path.setAttribute("stroke-width", "3.4");
  svg.append(path);
  return svg;
}
/** A small painted thing, beside a line of the first screen's list. */
export function sign(name) { const image = new Image(); image.src = new URL(`./art/sign-${name}.webp`, import.meta.url); image.alt = ""; image.className = "sign"; image.draggable = false; return image; }
