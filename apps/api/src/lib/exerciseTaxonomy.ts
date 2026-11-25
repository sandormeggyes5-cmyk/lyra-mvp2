// Feste Wertelisten der Übungs-Taxonomie. Die Bibliothek (prisma/seed.ts)
// nutzt genau diese Werte; praxiseigene Übungen werden dagegen validiert,
// damit Filter und Gruppierung in der UI nicht an Freitext zerfallen.

export const BODY_REGIONS = [
  'Atmung', 'BWS', 'Core', 'Ganzkörper', 'Hüfte', 'HWS', 'Knie', 'LWS', 'Rücken', 'Schulter', 'Sprunggelenk',
] as const;

export const EXERCISE_TYPES = [
  'Mobilisation', 'Kräftigung', 'Dehnung', 'Stabilisation', 'Koordination', 'Atmung',
] as const;

export const POSITIONS = ['Rückenlage', 'Bauchlage', 'Seitlage', 'Vierfüßler', 'Sitz', 'Stand'] as const;

export const EQUIPMENT = ['ohne', 'Theraband', 'Ball', 'Stuhl', 'Wand', 'Matte'] as const;

export const DIFFICULTY_MIN = 1;
export const DIFFICULTY_MAX = 5;
