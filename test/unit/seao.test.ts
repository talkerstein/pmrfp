import { describe, expect, it } from "vitest";
import { classifySeao, latestByOcid, regionForSeao, seaoTitleText, seaoToRfpInsert, type OcdsRelease } from "@/lib/tenders/seao";
import { publicTenderSource } from "@/lib/tenders/sources";

const TODAY = "2026-09-23";
const rel = (title: string, over: Partial<NonNullable<OcdsRelease["tender"]>> = {}, city = "Montréal"): OcdsRelease => ({
  ocid: "ocds-ec9k95-1",
  date: "2026-09-15T10:00:00-04:00",
  parties: [{ name: "Ville de Montréal", roles: ["buyer"], address: { locality: city } }],
  buyer: { name: "Ville de Montréal" },
  tender: {
    id: "26-12345",
    title,
    status: "active",
    procurementMethod: "open",
    mainProcurementCategory: "works",
    items: [{ description: "C01 - Bâtiments" }],
    tenderPeriod: { startDate: "2026-09-10T00:00:00-04:00", endDate: "2026-10-13T14:00:00-04:00" },
    documents: [{ url: "https://seao.gouv.qc.ca/avis-resultat-recherche/consulter?ItemId=abc" }],
    ...over,
  },
});

describe("SEAO", () => {
  it("matches French trade vocabulary", () => {
    expect(classifySeao(rel("Déneigement du secteur nord 2026-2029"), TODAY)).toEqual(["snow-removal"]);
    expect(classifySeao(rel("Réfection des toitures Aile P - Hôpital Notre-Dame"), TODAY)).toContain("roofing");
    expect(classifySeao(rel("Mise à niveau CVAC de la cuisine"), TODAY)).toEqual(["hvac"]);
  });
  it("doesn't read the Chaudière-Appalaches region as a boiler", () => {
    expect(classifySeao(rel("Contrat à exécution sur demande - Serrurerie - Chaudière-Appalaches"), TODAY)).toEqual(["locksmith"]);
  });
  it("skips civil works, goods, direct awards, engineering and closed calls", () => {
    expect(classifySeao(rel("Réfection de l'émissaire", { items: [{ description: "C02 - Ouvrages de génie civil" }] }), TODAY)).toEqual([]);
    expect(classifySeao(rel("Fourniture d'articles de plomberie", { mainProcurementCategory: "goods" }), TODAY)).toEqual([]);
    expect(classifySeao(rel("Déneigement", { procurementMethod: "direct" }), TODAY)).toEqual([]);
    expect(classifySeao(rel("Services d'ingénierie mécanique-électrique"), TODAY)).toEqual([]);
    expect(classifySeao(rel("Déneigement", { tenderPeriod: { endDate: "2026-09-01T00:00:00-04:00" } }), TODAY)).toEqual([]);
  });
  // Calls measured on SEAO's open list of 2026-11-30.
  const services = (code: string) => ({ mainProcurementCategory: "services", items: [{ description: code }] });
  it("keeps calls that give the building's civic address", () => {
    expect(seaoTitleText("Remplacement de la toiture - 227, rue Racine Est, Saguenay (Québec) G7H 7B4")).toBe(
      "remplacement de la toiture - , saguenay (quebec) g7h 7b4",
    );
    expect(classifySeao(rel("Remplacement de la toiture - 227, rue Racine Est, Saguenay (Québec) G7H 7B4"), TODAY)).toEqual(["roofing"]);
    expect(classifySeao(rel("Construction d’un nouvel immeuble au 959, 3e rue, Chibougamau (Québec) G8P 1R4"), TODAY)).toEqual(["general-contracting"]);
    expect(classifySeao(rel("Entretien ménager - 1935-1955, rue des Cascades, Saint-Hyacinthe (Québec) J2S 8K9", services("S9 - Entretien de bâtiments")), TODAY)).toEqual(["cleaning-janitorial"]);
    // A street with no civic number is still road work.
    expect(classifySeao(rel("Réfection de la rue Principale"), TODAY)).toEqual([]);
    expect(classifySeao(rel("Réfection de la rue Principale", services("S9 - Entretien de bâtiments")), TODAY)).toEqual([]);
  });
  it("reads a C01 building call with no trade word as general contracting", () => {
    expect(classifySeao(rel("Construction d'un nouveau garage municipal"), TODAY)).toEqual(["general-contracting"]);
    expect(classifySeao(rel("Construction caserne de pompiers et garage de voirie"), TODAY)).toEqual(["general-contracting"]);
    expect(classifySeao(rel("Aménagement de l’URDE clinique à l’Hôpital de Verdun"), TODAY)).toEqual(["general-contracting"]);
    // Services keep needing a trade word.
    expect(classifySeao(rel("Gestion documentaire", services("S5 - Services administratifs")), TODAY)).toEqual([]);
  });
  it("keeps power stations, plants, cabling and design out of C01", () => {
    expect(classifySeao(rel("Montréal / Poste Des Sources (315-25 kV) - Travaux de pérennité et mise à niveau"), TODAY)).toEqual([]);
    expect(classifySeao(rel("Mauricie / Poste La Trenche - Réfection du poste de départ de la centrale"), TODAY)).toEqual([]);
    expect(classifySeao(rel("Construction d'une nouvelle usine d'eau potable"), TODAY)).toEqual([]);
    expect(classifySeao(rel("Mise à niveau du poste de pompage d'égout sanitaire Major"), TODAY)).toEqual([]);
    expect(classifySeao(rel("Câblage réseau"), TODAY)).toEqual([]);
    expect(classifySeao(rel("Services d'architecture pour l'agrandissement de l'école"), TODAY)).toEqual([]);
    // A trade call at a plant is still a trade call.
    expect(classifySeao(rel("Réfection des toitures pour le bâtiment de Désinfection à l’usine d’épuration des eaux usées"), TODAY)).toContain("roofing");
    expect(classifySeao(rel("Assainissement des systèmes de ventilation - Phase 2 – École secondaire du Chêne-Bleu"), TODAY)).toEqual(["hvac"]);
  });
  it("knows the building-trade words SEAO buyers used in November 2026", () => {
    expect(classifySeao(rel("Remplacement de systèmes d'appel de garde"), TODAY)).toEqual(["electrical"]);
    expect(classifySeao(rel("Remplacement des chambres froides et congelées à l'hôpital d'Alma"), TODAY)).toEqual(["hvac"]);
    expect(classifySeao(rel("Service d'entretien du CVAC et équipements mécaniques de l'Aréna d'Outremont", services("S9 - Entretien de bâtiments")), TODAY)).toEqual(["hvac"]);
    expect(classifySeao(rel("Installation d’une nouvelle clôture extérieure au CRJDA de Sainte-Thérèse"), TODAY)).toEqual(["fencing"]);
    expect(classifySeao(rel("MRB - PSO - Remplacement de poignées et de serrures"), TODAY)).toEqual(["locksmith"]);
    expect(classifySeao(rel("Modernisation des escaliers mécaniques - Pavillon A et B"), TODAY)).toEqual(["elevator-services"]);
    expect(classifySeao(rel("Entretien des espaces verts", services("S9 - Entretien de bâtiments et de terrains")), TODAY)).toEqual(["landscaping"]);
    expect(classifySeao(rel("Centrale de surveillance des systèmes d'alarmes"), TODAY)).toEqual(["security-systems"]);
    // Septic pumping is a truck service, not plumbing.
    expect(classifySeao(rel("Vidange sélective des fosses septiques", services("S14 - Services environnementaux")), TODAY)).toEqual([]);
  });
  it("keeps only the newest release per tender", () => {
    const a = rel("Déneigement");
    const b = { ...rel("Déneigement (addenda 1)"), date: "2026-09-18T10:00:00-04:00" };
    expect(latestByOcid([a, b]).map((r) => r.tender?.title)).toEqual(["Déneigement (addenda 1)"]);
  });
  it("maps region, link and attribution", () => {
    expect(regionForSeao(rel("x"))).toBe("montreal");
    expect(regionForSeao(rel("x", {}, "Rimouski"))).toBe("quebec");
    const ins = seaoToRfpInsert(rel("Déneigement du secteur nord"), TODAY)!;
    expect(ins.source_url).toContain("seao.gouv.qc.ca");
    expect(ins.source_notes).toContain("CC BY 4.0");
    expect(ins.deadline).toBe("2026-10-13");
    expect(publicTenderSource(ins.slug).key).toBe("seao");
  });
});
