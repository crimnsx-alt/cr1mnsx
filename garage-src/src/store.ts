import { get, set, createStore } from "idb-keyval";
import { gunzipSync, strFromU8 } from "fflate";
import {
  initial,
  makeCar,
  validState,
  validQuote,
  type State,
  type Quote,
  type Car,
} from "./domain.ts";
import {
  estimateIndex,
  type Data,
  type PhotoIndex,
  type Estimate,
} from "./guide";
export let guide: Data | undefined;
export let estimates = new Map<string, Estimate>();
export let images: PhotoIndex = {};
async function loadFile<T>(name: string, onlineOnly = false): Promise<T> {
  const res = await fetch("./" + name + ".gz", {
    cache: onlineOnly ? "no-store" : "default",
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw Error(name);
  const bytes = new Uint8Array(await res.arrayBuffer());
  return JSON.parse(strFromU8(bytes[0] === 31 ? gunzipSync(bytes) : bytes));
}
function applyPrices(data: Data) {
  if (!data?.fx?.rate || !data.quotes || !data.sources)
    throw Error("Нет справочника");
  estimates = estimateIndex(cars, data);
  guide = data;
}
const db = createStore("hw-garage-v1", "garage");
export let state = initial(),
  cars: Car[] = [],
  feed: Quote[] = [],
  checked = "",
  notice = "",
  online = navigator.onLine;
export const find = (id: string) =>
  state.custom.find((c) => c.id === id) || byId.get(id);
export const all = () => [...state.custom, ...cars];
const byId = new Map<string, Car>();
export const prices = () => feed.concat(state.quotes);
let render = () => {},
  timer = 0,
  dirty = false,
  revision = 0,
  seq = 0,
  busy = false;
export let api = import.meta.env.PUBLIC_GARAGE_API?.replace(/\/$/, "") || "",
  status = "Локально",
  conflict = false;
const key = () => sessionStorage.getItem("hw-session");
export function toast(message: string) {
  notice = message;
  render();
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    notice = "";
    render();
  }, 3500);
}
const persist = () =>
  set("data", { state, revision, dirty }, db).catch(() =>
    toast("Не удалось записать данные. Скачайте копию в настройках."),
  );
export function save(patch: Partial<State>, msg?: string) {
  state = { ...state, ...patch };
  dirty = true;
  seq++;
  void persist();
  if (msg) toast(msg);
  else render();
  void sync();
}
async function request(method: string, payload?: object) {
  const r = await fetch(api + "/v1/garage", {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key(),
    },
    body: payload ? JSON.stringify(payload) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (r.status === 401) {
    sessionStorage.removeItem("hw-session");
    throw new Error("Проверьте ключ доступа");
  }
  if (r.status === 409) {
    conflict = true;
    throw new Error("На сервере есть изменения");
  }
  if (!r.ok) throw new Error("Ошибка сервера " + r.status);
  return await r.json();
}
export async function sync(token?: string, choice?: "pull" | "push") {
  if (token) sessionStorage.setItem("hw-session", token);
  if (!api || !key() || !online || busy || (conflict && !choice)) return;
  busy = true;
  status = "Синхронизация…";
  render();
  const before = seq;
  try {
    const remote = await request("GET");
    if (choice === "pull" || (!dirty && remote.revision > revision)) {
      if (!validState(remote.state)) throw new Error("Копия недоступна");
      if (seq !== before) throw new Error("Повторите синхронизацию");
      state = remote.state;
      dirty = false;
      revision = remote.revision;
    } else if (dirty || choice === "push") {
      if (remote.revision !== revision && choice !== "push") {
        conflict = true;
        throw new Error("На сервере есть изменения");
      }
      const result = await request("PUT", { state, revision: remote.revision });
      revision = result.revision;
      dirty = seq !== before;
    }
    conflict = false;
    status = "Синхронизировано";
    await persist();
  } catch (e) {
    status = (e as Error).message || "Ошибка связи";
  } finally {
    busy = false;
    render();
    if (seq !== before && dirty) void sync();
  }
}
export async function refresh(show = true) {
  try {
    if (show && !online) throw Error("offline");
    const current = await loadFile<Data>("guide", true);
    applyPrices(current);
    const endpoint = import.meta.env.PUBLIC_PRICE_FEED || "./prices.json";
    const r = await fetch(endpoint, {
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw Error();
    const list = await r.json();
    if (!Array.isArray(list) || !list.every(validQuote)) throw Error();
    if (!list.length && feed.length) throw Error();
    feed = list;
    checked = new Date().toISOString();
    await set("feed", { feed, checked }, db);
    if (show)
      toast(
        list.length
          ? "Цены обновлены"
          : "Справочник проверен · курс ЦБ от " +
              current.fx.date.split("-").reverse().join("."),
      );
  } catch {
    if (show) toast("Не удалось обновить. Сохранены прежние цены.");
  }
  render();
}
export async function init(fn: () => void) {
  const [local, last, raw, pics, data] = await Promise.all([
    get("data", db),
    get("feed", db),
    fetch("./catalog.gz").then((r) => r.arrayBuffer()),
    loadFile<PhotoIndex>("photos").catch(() => ({})),
    loadFile<Data>("guide").catch(() => null),
  ]);
  const bytes = new Uint8Array(raw);
  const rows = JSON.parse(
    strFromU8(bytes[0] === 31 ? gunzipSync(bytes) : bytes),
  );
  cars = rows.map(makeCar);
  images = pics;
  if (data) applyPrices(data);
  cars.forEach((c) => byId.set(c.id, c));
  if (local) {
    state = local.state;
    revision = local.revision;
    dirty = local.dirty;
  }
  if (last) {
    feed = last.feed;
    checked = last.checked;
  }
  render = fn;
  fn();
  window.addEventListener("offline", () => {
    online = false;
    fn();
  });
  window.addEventListener("online", () => {
    online = true;
    fn();
    void refresh(false);
    void sync();
  });
  function check() {
    if (online && document.visibilityState === "visible") {
      if (!checked || Date.now() - Date.parse(checked) > 43200000)
        void refresh(false);
      void sync();
    }
  }
  check();
  document.addEventListener("visibilitychange", check);
  setInterval(check, 900000);
  if ("serviceWorker" in navigator && import.meta.env.PROD)
    navigator.serviceWorker
      .register("./sw.js", { scope: "./" })
      .catch(() => toast("Офлайн-режим недоступен"));
}
