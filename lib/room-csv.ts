/** One selected hostel/floor/block per upload. Keep room identifiers as text. */
export function parseRoomCsv(input: string): string[] {
  if (input.length > 32000) throw new Error("CSV must be under 32 KB.");
  const lines = input.replace(/^\uFEFF/, "").split(/\r?\n/).filter(line => line.trim());
  if (lines.shift()?.trim().toLowerCase() !== "room") throw new Error('Use the template with one column headed "room". Select hostel, floor and block on this page.');
  if (!lines.length || lines.length > 500) throw new Error("Import 1–500 actual rooms per file.");
  const rooms = lines.map((line, index) => {
    let room = line.trim();
    if (room.startsWith('"')) {
      if (!/^"(?:[^"]|"")*"$/.test(room)) throw new Error(`Invalid CSV at row ${index + 2}.`);
      room = room.slice(1,-1).replace(/""/g,'"').trim();
    } else if (/[",]/.test(room)) throw new Error(`Expected one room column at row ${index + 2}.`);
    if (!room || room.length > 40 || /[\u0000-\u001f]/.test(room) || /^[=+@]/.test(room)) throw new Error(`Invalid room at row ${index + 2}. Use literal room identifiers, not formulas.`);
    return room;
  });
  if (new Set(rooms).size !== rooms.length) throw new Error("Duplicate room numbers in CSV. Remove duplicates before importing.");
  return rooms;
}
