export type StoreRecord = {
  id: string;
  commercialist: string;
  day: string;
  route: string;
  code: string;
  name?: string;
  phone: string;
  location: string;
  adminNote: string;
};

export type NewStoreInput = {
  commercialist: string;
  day: string;
  route: string;
  code: string;
  name?: string;
  phone: string;
  location: string;
  adminNote: string;
};
