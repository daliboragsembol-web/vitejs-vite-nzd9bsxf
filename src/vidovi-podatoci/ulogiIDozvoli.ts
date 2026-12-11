export type SiteUlogi =
  | 'komercijalist'
  | 'vozac'
  | 'magacin'
  | 'supervizor'
  | 'administracija'
  | 'admin';

export interface DozvoliZaUloga {
  mozeDaGledaSamoIzvestai: boolean;
  mozeDaKreirajIliUreduva: boolean;
  mozeDaMenjaSifriIPodesuvanja: boolean;
}

export const DOZVOLI_PO_ULOGA: Record<SiteUlogi, DozvoliZaUloga> = {
  komercijalist: {
    mozeDaGledaSamoIzvestai: false,
    mozeDaKreirajIliUreduva: false,
    mozeDaMenjaSifriIPodesuvanja: false,
  },
  vozac: {
    mozeDaGledaSamoIzvestai: false,
    mozeDaKreirajIliUreduva: false,
    mozeDaMenjaSifriIPodesuvanja: false,
  },
  magacin: {
    mozeDaGledaSamoIzvestai: false,
    mozeDaKreirajIliUreduva: false,
    mozeDaMenjaSifriIPodesuvanja: false,
  },
  supervizor: {
    mozeDaGledaSamoIzvestai: true,
    mozeDaKreirajIliUreduva: false,
    mozeDaMenjaSifriIPodesuvanja: false,
  },
  administracija: {
    mozeDaGledaSamoIzvestai: false,
    mozeDaKreirajIliUreduva: true,
    mozeDaMenjaSifriIPodesuvanja: false,
  },
  admin: {
    mozeDaGledaSamoIzvestai: false,
    mozeDaKreirajIliUreduva: true,
    mozeDaMenjaSifriIPodesuvanja: true,
  },
};
