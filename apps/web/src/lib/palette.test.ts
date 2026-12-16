import { describe, expect, it } from "vitest";
import { actions, grouped, hitItems, hrefFor, lawItems, matchParts, pushRecent } from "./palette";

const nb = "11111111-1111-1111-1111-111111111111";

describe("command palette", () => {
  it("offers actions that fit the visitor and the query", () => {
    const guest = actions("", { signedIn: false, isAdmin: false }).map((a) => a.title);
    expect(guest).toContain("Войти");
    expect(guest).not.toContain("Админка");
    expect(actions("пароль", { signedIn: true, isAdmin: false }).map((a) => a.title)).toEqual(["Аккаунт и настройки"]);
    // #319: the admin area is never offered in ordinary navigation, even to an admin
    expect(actions("админ", { signedIn: true, isAdmin: true }).map((a) => a.title)).not.toContain("Админка");
  });

  it("opens each result where it lives", () => {
    expect(hrefFor({ kind: "notebook", id: nb, notebook_id: nb, notebook_title: "A", title: "A" })).toBe(`/app/n/${nb}`);
    expect(hrefFor({ kind: "review", id: "r1", notebook_id: nb, notebook_title: "A", title: "x" })).toBe(`/app/n/${nb}?tab=review&review=r1`);
    expect(hrefFor({ kind: "question", id: "q1", notebook_id: nb, notebook_title: "A", title: "x", answer_id: "a1" })).toBe(`/app/n/${nb}?answer=a1`);
    const [doc] = hitItems([{ kind: "source", id: "s1", notebook_id: nb, notebook_title: "Спор", title: "Договор" }]);
    expect(doc!.hint).toBe("в блокноте «Спор»");
  });

  it("names a law hit by its article and opens that article", () => {
    const [law] = lawItems([{ slug: "labor-code", law_title: "Трудовой кодекс РК", ord: 172, path: "Глава 6 > Статья 68 > п. 1", snippet: "не должна «‹превышать›» 40 часов" }]);
    expect(law!.title).toContain("Статья 68");
    expect(law!.href).toBe("/library/labor-code?article=172");
    expect(law!.hint).toBe("не должна превышать 40 часов");
  });

  it("groups in a fixed order and highlights matches", () => {
    const g = grouped([...lawItems([{ slug: "x", law_title: "Закон", ord: 1, path: "Статья 1", snippet: "" }]), ...actions("", { signedIn: false, isAdmin: false })]);
    expect(g.map((x) => x.group)).toEqual(["Действия", "Законы"]);
    expect(matchParts("Трудовой договор", "ДОГОВ")).toEqual([{ text: "Трудовой ", hit: false }, { text: "догов", hit: true }, { text: "ор", hit: false }]);
    expect(matchParts("a+b", "+")).toEqual([{ text: "a+b", hit: false }]);
  });

  it("keeps a short, deduplicated recent list", () => {
    let list: string[] = [];
    for (const q of ["договор", "ст. 68", "Договор", "x"]) list = pushRecent(list, q);
    expect(list).toEqual(["Договор", "ст. 68"]);
  });
});
