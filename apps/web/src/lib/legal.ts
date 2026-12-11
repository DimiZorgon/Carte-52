export const PUBLISHER_NAME = 'Carte-52';
export const PUBLISHER_STATUS = 'Projet indépendant · Éditeur particulier';
export const HOSTING_DISCLOSURE =
  'Application web et serveur de jeu auto-hébergés ; base de données et authentification hébergées sur Supabase (région Union européenne).';

export function getContactEmail(): string {
  const configured = process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim();
  return configured && configured.length > 0
    ? configured
    : 'dimi.noullez@gmail.com';
}
