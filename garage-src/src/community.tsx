import { useEffect, useState } from "preact/hooks";
import { state, save } from "./store";
import type { Car, Item } from "./domain";

type Rank = { nickname: string; avatar: string | null; count: number };
type Profile = Rank & {
  login: string;
  ranked: number;
  collection: { items: Item[]; custom: Car[] };
};
const endpoint = import.meta.env.PUBLIC_COMMUNITY_API?.replace(/\/$/, "");
const sessionKey = "garage-community-token";

async function request(path: string, method = "GET", data?: object) {
  const token = sessionStorage.getItem(sessionKey);
  const response = await fetch(endpoint + "/v1/" + path, {
    method,
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(
      {
        401: "Проверьте логин и пароль или войдите снова.",
        409: "Этот логин уже занят.",
        413: "Коллекция слишком велика для загрузки.",
        422: "Проверьте данные формы.",
        429: "Слишком много попыток. Попробуйте через минуту.",
      }[response.status] || "Сервис недоступен. Попробуйте позже.",
    );
  return response.status === 204 ? undefined : response.json();
}

async function avatarImage(file: File) {
  if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)
    throw new Error("Выберите изображение до 10 МБ.");
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 144;
    const ctx = canvas.getContext("2d")!;
    const size = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 144, 144);
    ctx.drawImage(
      img,
      (img.naturalWidth - size) / 2,
      (img.naturalHeight - size) / 2,
      size,
      size,
      0,
      0,
      144,
      144,
    );
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Avatar({
  nickname,
  avatar,
}: {
  nickname: string;
  avatar: string | null;
}) {
  return avatar ? (
    <img class="community-avatar" alt="" src={avatar} />
  ) : (
    <span class="community-avatar" aria-hidden="true">
      {nickname.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Community() {
  const [profile, setProfile] = useState<Profile>();
  const [rank, setRank] = useState<Rank[]>([]);
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function perform(task: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Ошибка соединения.");
    } finally {
      setBusy(false);
    }
  }
  async function refreshRank() {
    setRank(await request("ranking"));
  }
  useEffect(() => {
    if (endpoint)
      void perform(async () => {
        await refreshRank();
        if (sessionStorage.getItem(sessionKey))
          setProfile(await request("profile"));
      });
  }, []);

  if (!endpoint)
    return (
      <div class="box">Аккаунты и рейтинг пока не подключены к серверу.</div>
    );
  return (
    <>
      <p role="status">{message}</p>
      {!profile ? (
        <form
          class="box"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void perform(async () => {
              const { token } = await request(
                register ? "register" : "login",
                "POST",
                {
                  login: String(fields.get("login")).trim().toLowerCase(),
                  password: fields.get("password"),
                },
              );
              sessionStorage.setItem(sessionKey, token);
              setProfile(await request("profile"));
              setRegister(false);
            });
          }}
        >
          <label>
            Логин
            <input
              name="login"
              autoCapitalize="none"
              autoComplete="username"
              required
              pattern="[a-zA-Z0-9_]{3,24}"
              title="От 3 до 24 латинских букв, цифр или знаков подчёркивания"
            />
          </label>
          <label>
            Пароль
            <input
              name="password"
              type="password"
              minLength={10}
              maxLength={128}
              required
              autoComplete={register ? "new-password" : "current-password"}
            />
          </label>
          <button class="primary" disabled={busy}>
            {register ? "Создать аккаунт" : "Войти"}
          </button>
          <button
            class="text"
            type="button"
            disabled={busy}
            onClick={() => setRegister(!register)}
          >
            {register ? "Уже есть аккаунт" : "Зарегистрироваться"}
          </button>
        </form>
      ) : (
        <div class="box">
          <div class="community-person">
            <Avatar {...profile} />
            <b>{profile.login}</b>
          </div>
          <label>
            Ник
            <input
              value={profile.nickname}
              maxLength={32}
              onInput={(e) =>
                setProfile({ ...profile, nickname: e.currentTarget.value })
              }
            />
          </label>
          <label>
            Аватар
            <input
              type="file"
              accept="image/*"
              disabled={busy}
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file)
                  void perform(async () =>
                    setProfile({ ...profile, avatar: await avatarImage(file) }),
                  );
              }}
            />
          </label>
          {profile.avatar && (
            <button
              class="text"
              onClick={() => setProfile({ ...profile, avatar: null })}
            >
              Убрать аватар
            </button>
          )}
          <label class="inline">
            <input
              type="checkbox"
              checked={!!profile.ranked}
              onChange={(e) =>
                setProfile({
                  ...profile,
                  ranked: Number(e.currentTarget.checked),
                })
              }
            />
            Участвовать в рейтинге
          </label>
          <p>
            В топе учитываются разные выпуски из каталога, сохранённые в
            аккаунте.
          </p>
          <button
            class="primary"
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                const { nickname, avatar, ranked } = profile;
                await request("profile", "PUT", {
                  nickname,
                  avatar,
                  ranked: !!ranked,
                });
                setProfile(await request("profile"));
                await refreshRank();
                setMessage("Профиль сохранён.");
              })
            }
          >
            Сохранить профиль
          </button>
          <button
            class="soft"
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                if (
                  !confirm(
                    "Сохранить текущие машинки в аккаунте? Это заменит ранее сохранённую копию.",
                  )
                )
                  return;
                const { nickname, avatar, ranked } = profile;
                await request("profile", "PUT", {
                  nickname,
                  avatar,
                  ranked: !!ranked,
                  collection: { items: state.items, custom: state.custom },
                });
                setProfile(await request("profile"));
                await refreshRank();
                setMessage("Коллекция сохранена в аккаунте.");
              })
            }
          >
            Сохранить коллекцию в аккаунт
          </button>
          <button
            class="soft"
            disabled={busy || !profile.collection.items.length}
            onClick={() => {
              const items = new Map(state.items.map((item) => [item.id, item]));
              const custom = new Map(state.custom.map((car) => [car.id, car]));
              for (const car of profile.collection.custom)
                if (!custom.has(car.id)) custom.set(car.id, car);
              for (const item of profile.collection.items)
                if (!items.has(item.id)) items.set(item.id, item);
              save(
                { items: [...items.values()], custom: [...custom.values()] },
                "Коллекция добавлена в гараж",
              );
            }}
          >
            Добавить машинки из аккаунта
          </button>
          <button
            class="text"
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                try {
                  await request("session", "DELETE");
                } finally {
                  sessionStorage.removeItem(sessionKey);
                  setProfile(undefined);
                }
              })
            }
          >
            Выйти
          </button>
        </div>
      )}
      <div class="box">
        <h2>Топ коллекций</h2>
        {!rank.length && !busy && <p>В рейтинге пока нет коллекций.</p>}
        <ol class="community-rank">
          {rank.map((person) => (
            <li>
              <div class="community-person">
                <Avatar {...person} />
                <span>{person.nickname}</span>
                <b>{person.count}</b>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
