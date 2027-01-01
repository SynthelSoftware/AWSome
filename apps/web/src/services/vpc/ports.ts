export const showPorts = (from: number | undefined, to: number | undefined) =>
  from === undefined || from === -1 ? 'All' : from === to ? String(from) : `${from} - ${to}`;

/** Reads "80" or "8000-8100". */
export function readPorts(text: string): [number, number] | undefined {
  const match = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(text);
  return match ? [Number(match[1]), Number(match[2] ?? match[1])] : undefined;
}

const protocolNames: Record<string, string> = {
  '-1': 'All',
  '1': 'ICMP',
  '6': 'TCP',
  '17': 'UDP',
  '58': 'ICMPv6',
};
export const protocolName = (protocol: string) => protocolNames[protocol] ?? protocol.toUpperCase();
