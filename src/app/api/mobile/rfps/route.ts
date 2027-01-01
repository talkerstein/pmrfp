import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { UUID } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { readVpsMobileSession } from "@/lib/d1/vps-mobile-session";
import { readVpsRfpDetail } from "@/lib/d1/vps-rfp-detail";
import { customerAppAuthority } from "../../../../../workers/d1-api/customer-signup";
import { closingDayPassed, localDays } from "@/lib/data/closing-day";
import { displayText, displayTitle } from "@/lib/tenders/title";
import { checkRateLimit, rateLimitResponse } from "@/lib/rate-limit";

const columns="id,title,slug,summary,city,province,deadline,published_at,source_type";
const headers={"cache-control":"private, no-store"};
const json=(data:unknown,status=200)=>Response.json(data,{status,headers});
type Teaser={id:string;title:string;slug:string;summary:string|null;province:string|null;deadline:string|null;source_type?:string|null};
/** Readable text for the app: broken characters repaired, fragment titles replaced. The source type itself is not sent. */
function readable({source_type,...row}:Teaser){
  return {...row,title:displayTitle(row.title,source_type,{summary:row.summary}).title,summary:displayText(row.summary,source_type)};
}
export async function GET(request:Request) {
  if (!isVpsLiveCustomerAuth()) return json({error:"unavailable"},404);
  const limited=await checkRateLimit(request,"default");
  if (limited) return rateLimitResponse(limited);
  const q=new URL(request.url).searchParams;
  const id=q.get("id");
  if (id && !UUID.test(id)) return json({error:"Invalid listing."},400);
  const db=vpsAppDatabase();
  if (!id) {
    const limit=Math.max(1,Math.min(100,Math.trunc(Number(q.get("limit")))||50));
    // Open until the closing day ends where the job is. SQL cuts at the latest clock there is, the loop at each job's own.
    const dayIn=localDays();
    const earliest=dayIn("Hawaii");
    // Jobs that closed in the east but not yet in the west come first in this order: read past them.
    const over=earliest===dayIn("Newfoundland and Labrador")?0:500;
    const result=await db.prepare(`SELECT ${columns} FROM rfp_posts WHERE status='published' AND is_demo=0
      AND (deadline IS NULL OR date(deadline)>=?) AND ${customerAppAuthority}
      ORDER BY deadline IS NULL,deadline,id LIMIT ?`).bind(earliest,limit+over).all<Teaser>();
    return json(result.results.filter(row=>!closingDayPassed(row.deadline,row.province,dayIn)).slice(0,limit).map(readable));
  }
  const raw=await db.prepare(`SELECT ${columns} FROM rfp_posts WHERE id=? AND status='published' AND is_demo=0
    AND ${customerAppAuthority}`).bind(id).first<Teaser>();
  if (!raw) return json(null);
  const row=readable(raw);
  const session=await readVpsMobileSession(request).catch(()=>null);
  const full=session ? (await readVpsRfpDetail(row.slug,session.userId))?.item : null;
  if (!full) return json({rfp:row,locked:true});
  const contactVisible=full.contact_visibility==="public_contact";
  return json({rfp:{...row,scope:displayText(full.scope,raw.source_type),requirements:displayText(full.requirements,raw.source_type),budget_min:full.budget_public?full.budget_min:null,
    budget_max:full.budget_public?full.budget_max:null,budget_public:full.budget_public,
    contact_name:contactVisible?full.contact_name:null,contact_email:contactVisible?full.contact_email:null,
    contact_phone:contactVisible?full.contact_phone:null,submission_instructions:full.submission_instructions},locked:false});
}
