"use client";

import { useState } from "react";

export function FollowButton(props: { slug: string; following: boolean; signedIn: boolean; signInHref: string; t: { follow: string; following: string; hint: string } }) {
  const [following, setFollowing] = useState(props.following);
  const [busy, setBusy] = useState(false);
  if (!props.signedIn) return <span className="pi-follow"><a className="btn" href={props.signInHref}>{props.t.follow}</a><small>{props.t.hint}</small></span>;
  async function toggle() {
    setBusy(true);
    const action = following ? "unfollow" : "follow";
    const res = await fetch("/api/project-intel/follow", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug: props.slug, action }) }).catch(() => null);
    if (res?.ok) setFollowing(!following);
    setBusy(false);
  }
  return (
    <span className="pi-follow">
      <button type="button" className={following ? "btn" : "btn mint"} aria-pressed={following} onClick={() => void toggle()} disabled={busy} data-follow={following ? "on" : "off"}>
        {following ? props.t.following : props.t.follow}
      </button>
      <small>{props.t.hint}</small>
    </span>
  );
}
