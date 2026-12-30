const P: Record<string, string> = {
  home: "M3 11 12 4l9 7M5 10v10h14V10", calendar: "M4 6h16v15H4zM4 10h16M8 3v5M16 3v5", users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21c0-4 3-7 7-7s7 3 7 7M17 11a3 3 0 1 0-1-5.8M18 14c2.5.8 4 3.3 4 7",
  chat: "M4 5h16v11H9l-5 4z", star: "M12 3l2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100L3.200 9.500l6.100-.9z", bolt: "M13 3 5 14h6l-1 7 8-11h-6z",
  funnel: "M3 4h18l-7 8v7l-4 2v-9z", phone: "M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2", check: "M4 12l5 5L20 6",
  team: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M5 21c0-4 3-6 7-6s7 2 7 6", box: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10", mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3M5 11a7 7 0 0 0 14 0M12 18v3",
  spark: "M12 3l2.2 6.3L21 12l-6.8 2.7L12 21l-2.2-6.3L3 12l6.8-2.7z", chart: "M4 20V4M4 20h17M8 16v-5M13 16V7M18 16v-8", alert: "M12 4 2 20h20zM12 10v4M12 17v.5", money: "M12 3v18M16.5 7c-1-1.3-2.6-2-4.5-2-2.5 0-4.5 1.4-4.5 3.5S9.500 11.500 12 12s4.500 1.400 4.500 3.500S14.500 19 12 19c-2 0-3.700-.8-4.700-2.200",
  shield: "M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z",
};
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? P.spark} />
    </svg>
  );
}
