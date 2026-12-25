/**
 * Server-side message loader. Each namespace file under ./messages exports
 * { en, fr, es? }, with fr/es typed against en so a missing string is a type
 * error. A language without its own copy yet falls back to English.
 *
 * Client components never import this file (it holds every language); they
 * read CLIENT_NAMESPACES through I18nProvider with useT().
 */
import type { Locale } from "./config";
import common from "./messages/common";
import home from "./messages/home";
import homeV3 from "./messages/homeV3";
import v3Pages from "./messages/v3Pages";
import agencies from "./messages/agencies";
import shared from "./messages/shared";
import sharedClient from "./messages/sharedClient";
import board from "./messages/board";
import listDepth from "./messages/listDepth";
import boardClient from "./messages/boardClient";
import directory from "./messages/directory";
import directoryClient from "./messages/directoryClient";
import sales from "./messages/sales";
import salesClient from "./messages/salesClient";
import writer from "./messages/writer";
import benchmarks from "./messages/benchmarks";
import permitHistory from "./messages/permitHistory";
import projectIntel from "./messages/projectIntel";
import auth from "./messages/auth";
import dash from "./messages/dash";
import dashClient from "./messages/dashClient";
import pm from "./messages/pm";
import pmClient from "./messages/pmClient";
import jobs from "./messages/jobs";
import jobsClient from "./messages/jobsClient";
import seo from "./messages/seo";
import content from "./messages/content";
import misc from "./messages/misc";
import miscClient from "./messages/miscClient";
import partners from "./messages/partners";
import partnersClient from "./messages/partnersClient";
import forum from "./messages/forum";
import forumClient from "./messages/forumClient";
import marketplace from "./messages/marketplace";
import marketplaceClient from "./messages/marketplaceClient";
import founding from "./messages/founding";
import foundingClient from "./messages/foundingClient";
import reports from "./messages/reports";
import gcHub from "./messages/gcHub";
import karma from "./messages/karma";
import majorProjects from "./messages/majorProjects";
import portfolio from "./messages/portfolio";
import portfolioClient from "./messages/portfolioClient";
import work from "./messages/work";
import growth from "./messages/growth";
import growthClient from "./messages/growthClient";
import leads from "./messages/leads";
import trialFirst from "./messages/trialFirst";
import intel from "./messages/intel";
import bidResults from "./messages/bidResults";
import bidCompare from "./messages/bidCompare";
import policies from "./messages/policies";
import correctionsClient from "./messages/correctionsClient";
import buyers from "./messages/buyers";
import dedupeClient from "./messages/dedupeClient";
import pmJobs from "./messages/pmJobs";
import pmJobsClient from "./messages/pmJobsClient";
import towns from "./messages/towns";
import follows from "./messages/follows";
import townJobs from "./messages/townJobs";
import townJobsClient from "./messages/townJobsClient";
import townResults from "./messages/townResults";
import townResultsClient from "./messages/townResultsClient";
import rfpDepth from "./messages/rfpDepth";
import openData from "./messages/openData";
import roster from "./messages/roster";
import certs from "./messages/certs";
import certsClient from "./messages/certsClient";
import contracts from "./messages/contracts";
import properties from "./messages/properties";
import refer from "./messages/refer";
import contractsClient from "./messages/contractsClient";
import platform from "./messages/platform";
import platformCore from "./messages/platformCore";
import platformDaily from "./messages/platformDaily";
import platformPeople from "./messages/platformPeople";
import platformAudience from "./messages/platformAudience";
import platformMoney from "./messages/platformMoney";
import platformBets from "./messages/platformBets";
import platformFeed from "./messages/platformFeed";
import platformLive from "./messages/platformLive";
import platformAuto from "./messages/platformAuto";
import platformAds from "./messages/platformAds";
import platformGate from "./messages/platformGate";
import supplierAds from "./messages/supplierAds";
import collab from "./messages/collab";
import bidRoom from "./messages/bidRoom";
import assistant from "./messages/assistant";

const NAMESPACES = {
  common,
  supplierAds,
  home,
  homeV3,
  v3Pages,
  agencies,
  shared,
  sharedClient,
  board,
  listDepth,
  boardClient,
  directory,
  directoryClient,
  sales,
  salesClient,
  writer,
  benchmarks,
  permitHistory,
  projectIntel,
  auth,
  dash,
  dashClient,
  pm,
  pmClient,
  jobs,
  jobsClient,
  seo,
  content,
  misc,
  miscClient,
  partners,
  partnersClient,
  forum,
  forumClient,
  marketplace,
  marketplaceClient,
  founding,
  foundingClient,
  reports,
  gcHub,
  karma,
  majorProjects,
  portfolio,
  portfolioClient,
  work,
  growth,
  growthClient,
  leads,
  trialFirst,
  intel,
  bidResults,
  bidCompare,
  policies,
  correctionsClient,
  buyers,
  dedupeClient,
  pmJobs,
  pmJobsClient,
  towns,
  follows,
  townJobs,
  townJobsClient,
  townResults,
  townResultsClient,
  rfpDepth,
  openData,
  roster,
  certs,
  certsClient,
  contracts,
  contractsClient,
  properties,
  refer,
  platform,
  platformCore,
  platformDaily,
  platformPeople,
  platformAudience,
  platformMoney,
  platformBets,
  platformFeed,
  platformLive,
  platformAuto,
  platformAds,
  platformGate,
  collab,
  bidRoom,
  assistant,
};

type Namespaces = typeof NAMESPACES;
export type Messages = { [K in keyof Namespaces]: Namespaces[K]["en"] };

/** Namespaces shipped to the browser for client components. */
export const CLIENT_NAMESPACES = ["common", "sharedClient", "boardClient", "directoryClient", "salesClient", "writer", "auth", "dashClient", "pmClient", "jobsClient", "miscClient", "partnersClient", "marketplaceClient", "forumClient", "foundingClient", "portfolioClient", "growthClient", "correctionsClient", "dedupeClient", "pmJobsClient", "townJobsClient", "townResultsClient", "certsClient", "contractsClient"] as const satisfies readonly (keyof Messages)[];
export type ClientMessages = Pick<Messages, (typeof CLIENT_NAMESPACES)[number]>;

export function getDictionary(lang: Locale): Messages {
  const out = {} as Record<string, unknown>;
  for (const [ns, byLang] of Object.entries(NAMESPACES) as [string, Record<string, unknown>][]) {
    out[ns] = byLang[lang] ?? byLang.en;
  }
  return out as Messages;
}

export function clientMessages(lang: Locale): ClientMessages {
  const all = getDictionary(lang);
  return Object.fromEntries(CLIENT_NAMESPACES.map((ns) => [ns, all[ns]])) as ClientMessages;
}
