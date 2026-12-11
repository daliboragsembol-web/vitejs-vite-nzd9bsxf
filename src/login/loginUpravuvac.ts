import {
  DEFAULT_ADMIN_PASSWORD,
  loadLocalAdminPassword,
  loadLocalUsers,
  persistLocalAdminPassword,
} from '../aplikacija/lokalnaMemorija';
import { zemiOdTabela } from '../baza/supabaseBaranja';
import { SiteUlogi } from '../vidovi-podatoci/ulogiIDozvoli';
import {
  potvrdiAdminUpdateToken,
  proveriAdminUpdate,
  SostojbaAdminUpdate,
} from './adminUpdateProverka';
import {
  ispratiBaranjeZaResetLozinka,
  proveriBlokadaZaLogin,
  resetirajGresniObidi,
  seSovpagjaKorisnickoIme,
  zapisiGresenObid,
} from './loginPravila';

export interface SesijaKorisnik {
  id: string;
  firmaId: string;
  korisnickoIme: string;
  uloga: SiteUlogi;
  ime: string;
}

export interface RezultatOdNajava {
  uspesno: boolean;
  poraka: string;
  korisnik?: SesijaKorisnik;
  adminUpdate?: SostojbaAdminUpdate;
}

interface RedKorisnik {
  id: string;
  company_id: string;
  username: string;
  password: string;
  role: SiteUlogi;
  name?: string;
}

function mapirajLokalnaUloga(role: string): SiteUlogi {
  if (role === 'driver') return 'vozac';
  if (role === 'warehouse') return 'magacin';
  if (role === 'supervizor') return 'supervizor';
  if (role === 'administracija') return 'administracija';
  if (role === 'admin') return 'admin';
  return 'komercijalist';
}

function zemiLokalniKorisniciKakoRedovi(vkluciAdmin = true): RedKorisnik[] {
  const adminLozinka = loadLocalAdminPassword() || DEFAULT_ADMIN_PASSWORD;
  const adminRed: RedKorisnik = {
    id: 'local-admin',
    company_id: 'ag-sembol',
    username: 'admin',
    password: adminLozinka,
    role: 'admin',
    name: 'Администратор',
  };

  const lokalni = loadLocalUsers().map((u) => ({
    id: u.id,
    company_id: 'ag-sembol',
    username: u.username,
    password: u.password,
    role: mapirajLokalnaUloga(u.role),
    name: u.name || u.username,
  }));

  return vkluciAdmin ? [adminRed, ...lokalni] : lokalni;
}

export async function izvrsiNajava(
  korisnickoIme: string,
  lozinka: string
): Promise<RezultatOdNajava> {
  const cistoIme = korisnickoIme.trim();
  const cistaLozinka = lozinka.trim();

  if (!cistoIme || !cistaLozinka) {
    return {
      uspesno: false,
      poraka: 'Внеси корисничко име и лозинка.',
    };
  }

  const blokada = proveriBlokadaZaLogin(cistoIme);
  if (blokada.blokirano) {
    return {
      uspesno: false,
      poraka: `Премногу грешни обиди. Почекај уште ${blokada.preostanatiSekundi} секунди.`,
    };
  }

  let siteKorisnici: RedKorisnik[] = zemiLokalniKorisniciKakoRedovi(true);

  try {
    const odSupabase = await zemiOdTabela<RedKorisnik>('app_users');
    if (Array.isArray(odSupabase) && odSupabase.length > 0) {
      const bazaAdmin = odSupabase.find(
        (k) => k.role === 'admin' || seSovpagjaKorisnickoIme('admin', k.username)
      );
      if (bazaAdmin && String(bazaAdmin.password || '').trim()) {
        persistLocalAdminPassword(String(bazaAdmin.password).trim());
      }
      const lokalniBezAdmin = zemiLokalniKorisniciKakoRedovi(!bazaAdmin);
      siteKorisnici = [...odSupabase, ...lokalniBezAdmin];
    }
  } catch {
    // Продолжи со локалните корисници и admin ако базата не е достапна
  }

  const pronajden = siteKorisnici.find(
    (k) =>
      seSovpagjaKorisnickoIme(cistoIme, k.username) &&
      String(k.password || '').trim() === cistaLozinka
  );

  if (!pronajden) {
    const greska = zapisiGresenObid(cistoIme);
    const porakaPauza =
      greska.pauzaMinuti > 0
        ? ` Воведена е пауза од ${greska.pauzaMinuti} минути.`
        : '';
    return {
      uspesno: false,
      poraka: `Погрешно корисничко име или лозинка (обид бр. ${greska.brojGreski}).${porakaPauza}`,
    };
  }

  resetirajGresniObidi(cistoIme);
  const firmaId = pronajden.company_id || 'ag-sembol';

  const sesija: SesijaKorisnik = {
    id: pronajden.id,
    firmaId,
    korisnickoIme: pronajden.username,
    uloga: pronajden.role,
    ime: pronajden.name || pronajden.username,
  };

  let adminUpdate: SostojbaAdminUpdate | undefined;
  if (sesija.uloga === 'admin') {
    try {
      adminUpdate = await proveriAdminUpdate(firmaId);
    } catch {
      // Игнорирај ако нема конекција
    }
  }

  return {
    uspesno: true,
    poraka: 'Успешна најава.',
    korisnik: sesija,
    adminUpdate,
  };
}

export {
  ispratiBaranjeZaResetLozinka,
  potvrdiAdminUpdateToken,
  proveriAdminUpdate,
};
