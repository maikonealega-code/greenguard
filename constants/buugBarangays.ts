/**
 * Official 27 Barangays of the Municipality of Buug, Zamboanga Sibugay
 * plus standard citizen verification options for registration.
 */
export const BUUG_BARANGAYS: readonly string[] = [
  'Agutayan',
  'Bagong Borbon',
  'Basalem',
  'Bawang',
  'Bliss',
  'Bulaan',
  'Compostela',
  'Danlugan',
  'Datu Panas',
  'Del Monte',
  'Guintuloan',
  'Guitom',
  'Guminta',
  'Labrador',
  'Lantawan',
  'Mabuhay',
  'Maganay',
  'Manlin',
  'Muyo',
  'Pamintayan',
  'Pling',
  'Poblacion',
  'Pulog',
  'San Jose',
  'Talairan',
  'Talamimi',
  'Villacastor',
] as const;

export const CITIZEN_ID_TYPES: readonly string[] = [
  'Barangay ID',
  'National ID (PhilSys)',
  "Voter's ID",
  "Driver's License",
  'UMID / SSS / GSIS',
  'Postal ID',
  'Passport',
  'Student / Senior ID',
] as const;

export type CitizenGender = 'Male' | 'Female' | 'Prefer not to say';

export const GENDER_OPTIONS: readonly CitizenGender[] = [
  'Male',
  'Female',
  'Prefer not to say',
] as const;
