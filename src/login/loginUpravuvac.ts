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

  try {
    const korisnici = await zemiOdTabela<RedKorisnik>('app_users');
    const pronajden = korisnici.find(
      (k) =>
        seSovpagjaKorisnickoIme(cistoIme, k.username) &&
        k.password.trim() === cistaLozinka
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
      adminUpdate = await proveriAdminUpdate(firmaId);
    }

    return {
      uspesno: true,
      poraka: 'Успешна најава.',
      korisnik: sesija,
      adminUpdate,
    };
  } catch {
    return {
      uspesno: false,
      poraka: 'Грешка при проверка на најавата. Провери интернет конекција.',
    };
  }
}

export {
  ispratiBaranjeZaResetLozinka,
  potvrdiAdminUpdateToken,
  proveriAdminUpdate,
};
