import { rm } from "node:fs/promises";
import { join } from "node:path";

// Native map tiles are fetched from the public Turnits site instead of being
// copied into every mobile installation.
const maps = join(import.meta.dirname, "..", "dist", "maps");
await rm(maps, { recursive: true, force: true });
console.log("Mapas remotos para la app nativa; carpeta local eliminada.");
