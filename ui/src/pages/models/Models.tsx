// Models and where pictures go (plan mU, task B8; frames D3.5, D3.5b and D6.3; SPEC.md
// section 7, "Model installation from the interface"; owner decision O1-92). What runs on this
// Mac, with Get and its progress in bytes, Cancel and Remove; what runs in the cloud, with
// whether its key is set (never the key) and whether its recipient is approved; where
// pictures go, approved and revoked here and saved to the config; and the allowance, with
// Change the allowance. Keys live in the env file and are never shown, sent to the page or
// written by it. The address can say where to look (`?approve=`, `?backend=`, `?allowance`):
// it opens the review of a backend's recipient, a backend's row or the allowance's dialog,
// and approves nothing by itself.
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import { ApiError, type Client } from "../../api/client";
import { approvalOf, confirmEgress, listEgress, nameOf, reviewEgress, rowOfBackend, type Listed, type Row } from "../../api/egress";
import { receives, Recipients } from "../../components/Recipients";
import { COPY } from "../../copy/glossary";
import { bytes } from "../../format";
import type { ModelsFocus } from "../../shell/routes";
import { AllowanceDialog, AllowanceRow } from "./Allowance";
import {
  backendLine,
  backendState,
  cancelInstall,
  cancellable,
  getModel,
  installing,
  lineOf,
  listBackends,
  modelsOf,
  readSpend,
  removeModel,
  stateOf,
  type BackendInfo,
  type ModelInfo,
  type Spend,
} from "./catalogue";
import { EgressDialog, recipientsOf, type Asked } from "./Egress";
import { ModelRow } from "./ModelRow";

export interface ModelsProps {
  client: Client;
  focus?: ModelsFocus;
}

const sentence = (error: unknown) => (error instanceof Error ? error.message : String(error));
const words = COPY.models;

/** A refusal that says the config is not what was reviewed: the recipient is picked again. */
const stale = (error: unknown) => error instanceof ApiError && error.status === 409;

export function Models({ client, focus }: ModelsProps) {
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [backends, setBackends] = useState<BackendInfo[]>([]);
  const [spend, setSpend] = useState<Spend | null>(null);
  const [listed, setListed] = useState<Listed | null>(null);
  const [unlisted, setUnlisted] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  /** After a stale refusal: what the host said, and that the recipient is to be picked again. */
  const [pickAgain, setPickAgain] = useState<string | null>(null);
  const pickAgainAt = useRef<HTMLParagraphElement>(null);
  const [asked, setAsked] = useState(0);
  const [helping, setHelping] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [refused, setRefused] = useState<{ model: string; said: string } | null>(null);
  const [dialog, setDialog] = useState<Asked | null>(null);
  const [changing, setChanging] = useState(false);
  /** Which review the open dialog is of: a late answer to an earlier one acts on nothing. */
  const reviewing = useRef(0);
  const focused = useRef<string | null>(null);

  // The models, asked again every 250 ms while an install goes (an install has no events).
  useEffect(
    () =>
      client.poll<unknown>(
        () => "/api/models",
        (answer) => {
          const rows = modelsOf(answer);
          setModels(rows);
          return { after: 0, done: !rows.some(installing) };
        },
        (error) => setProblem(error.message),
        { backoff: false },
      ),
    [client, asked],
  );

  const readEgress = useCallback(
    () =>
      listEgress(client).then(
        (answer) => {
          setListed(answer);
          setUnlisted(null);
          return answer;
        },
        (error: unknown) => {
          setUnlisted(sentence(error));
          return null;
        },
      ),
    [client],
  );

  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => listBackends(client))
      .then(
        (answer) => live && setBackends(answer),
        (error: unknown) => live && setProblem(sentence(error)),
      );
    Promise.resolve()
      .then(() => readSpend(client))
      .then(
        (answer) => live && setSpend(answer),
        (error: unknown) => live && setProblem(sentence(error)),
      );
    void readEgress();
    return () => {
      live = false;
    };
  }, [client, asked, readEgress]);

  const again = () => setAsked((n) => n + 1);
  const act = (doing: () => Promise<unknown>) =>
    void Promise.resolve()
      .then(doing)
      .then(
        () => {
          setProblem(null);
          again();
        },
        (error: unknown) => {
          setProblem(sentence(error));
          again();
        },
      );

  // A refusal that says the config changed since the list was read closes the dialog: the
  // list is read again and the person picks the recipient again. Nothing is reviewed or
  // approved by itself, since a place in the list may name another recipient by then.
  const choose = (error: unknown) => {
    setDialog(null);
    setPickAgain(words.egress.stale(sentence(error)));
    void readEgress();
  };

  // A review is asked for by the key the list gave; the dialog shows the host's answer.
  const review = useCallback(
    (change: "approve" | "revoke", row: Row) => {
      setSaid(null);
      setPickAgain(null);
      setDialog({ change, key: row.key, row, review: null, busy: true });
      const mine = ++reviewing.current;
      reviewEgress(client, row.key).then(
        (answer) => setDialog((open) => (open && open.key === row.key ? { ...open, review: answer, busy: false } : open)),
        (error: unknown) => {
          if (stale(error)) {
            // A refusal of an earlier review, come late, leaves a newer dialog open.
            if (reviewing.current === mine) choose(error);
          } else setDialog((open) => (open && open.key === row.key ? { ...open, problem: sentence(error), busy: false } : open));
        },
      );
    },
    [client],
  );

  const openOn = (change: "approve" | "revoke", key: string) => {
    const row = listed?.recipients.find((one) => one.key === key);
    if (row) review(change, row);
  };

  const confirm = () => {
    const open = dialog;
    if (!open?.review || open.busy || open.problem) return;
    setDialog({ ...open, busy: true });
    const mine = reviewing.current;
    confirmEgress(client, open.change, open.review.id).then(
      (saved) => {
        if (reviewing.current === mine) setDialog(null);
        setSaid(saved.said);
        again();
      },
      (error: unknown) => {
        // An answer that comes after another review was opened leaves that dialog alone.
        if (reviewing.current !== mine) return;
        if (stale(error)) choose(error);
        // The review served once: the host's words stay on the dialog, which offers only Not now.
        else setDialog((now) => (now ? { ...now, busy: false, problem: sentence(error) } : now));
      },
    );
  };

  // The focus goes to the sentence that says to pick again, once the dialog has shut.
  useEffect(() => {
    if (pickAgain && !dialog) pickAgainAt.current?.focus();
  }, [pickAgain, dialog]);

  // Where the address says to look, once what it names is read.
  useEffect(() => {
    if (!focus) return;
    const id = focus.kind === "allowance" ? "allowance" : `${focus.kind}:${focus.capability}.${focus.backend}`;
    if (focused.current === id) return;
    if (focus.kind === "allowance") {
      focused.current = id;
      document.getElementById("allowance-title")?.scrollIntoView({ block: "center" });
      setChanging(true);
      return;
    }
    if (focus.kind === "approve") {
      if (!listed) return;
      focused.current = id;
      const row = rowOfBackend(listed, focus.capability, focus.backend);
      if (row) review("approve", row);
      return;
    }
    if (backends.length === 0 || models === null) return;
    focused.current = id;
    const row = document.querySelector<HTMLElement>(".model-row--focused");
    row?.scrollIntoView({ block: "center" });
    row?.focus();
  }, [focus, listed, backends, models, review]);

  const cloud = backends.filter((backend) => !backend.local);
  const usedBy = (model: string) => backends.filter((backend) => backend.local && backend.model === model).map((backend) => `${backend.capability} · ${backend.name}`);
  const onDisk = (models ?? []).filter((model) => model.state === "installed").reduce((sum, model) => sum + (model.bytes ?? 0), 0);
  // The backend the address names: a model's row when it runs here, else its own row.
  const target = focus?.kind === "backend" ? backends.find((one) => one.capability === focus.capability && one.name === focus.backend) : undefined;
  const file = spend?.config ?? words.egress.theConfig;

  const below = (model: string) => {
    if (removing === model)
      return (
        <div class="model-row__below" role="group" aria-label={words.removeIt(model)}>
          <p class="model-row__ask">{words.removeAsk(model)}</p>
          <span class="model-row__buttons">
            <button
              type="button"
              class="button button--main model-row__button"
              onClick={() => {
                setRemoving(null);
                setRefused(null);
                void Promise.resolve()
                  .then(() => removeModel(client, model))
                  .then(
                    () => again(),
                    (error: unknown) => {
                      setRefused({ model, said: sentence(error) });
                      again();
                    },
                  );
              }}
            >
              {words.removeIt(model)}
            </button>
            <button type="button" class="button button--second model-row__button" onClick={() => setRemoving(null)}>
              {words.keepIt}
            </button>
          </span>
        </div>
      );
    if (refused?.model === model)
      return (
        <div class="model-row__below model-row__below--refused">
          <p class="model-row__ask" role="alert">
            {refused.said}
          </p>
        </div>
      );
    return null;
  };

  return (
    <div class="models-page">
      <header class="models-page__head">
        <h1 class="models-page__title">{words.title}</h1>
        <p class="models-page__lead">{words.lead}</p>
      </header>
      {problem ? (
        <p class="models-page__problem" role="alert">
          {problem}
        </p>
      ) : null}
      <div class="models-page__panels">
        <section class="models-panel" aria-labelledby="models-mac">
          <header class="models-panel__head">
            <h2 id="models-mac" class="models-panel__title">
              {words.mac}
            </h2>
            <span class="models-panel__note">{words.macNote(bytes(onDisk))}</span>
          </header>
          {models === null ? <p class="models-panel__empty">{words.looking}</p> : null}
          {models !== null && models.length === 0 ? <p class="models-panel__empty">{words.noModels}</p> : null}
          {(models ?? []).map((model) => (
            <ModelRow
              key={model.name}
              name={model.name}
              line={lineOf(model, usedBy(model.name))}
              size={model.bytes}
              state={stateOf(model)}
              focused={Boolean(target?.local && target.model === model.name)}
              onGet={() => act(() => getModel(client, model.name))}
              onCancel={cancellable(model) ? () => act(() => cancelInstall(client, model.name)) : undefined}
              onRemove={() => {
                setRefused(null);
                setRemoving(model.name);
              }}
              onHowToAdd={model.sign_in && model.sign_in !== "none" ? () => setHelping(true) : undefined}
              below={below(model.name)}
            />
          ))}
        </section>
        <section class="models-panel" aria-labelledby="models-cloud">
          <header class="models-panel__head">
            <h2 id="models-cloud" class="models-panel__title">
              {words.cloud}
            </h2>
            <span class="models-panel__note">{words.cloudNote}</span>
          </header>
          {cloud.length === 0 ? <p class="models-panel__empty">{words.noCloud}</p> : null}
          {cloud.map((backend) => {
            const row = listed ? rowOfBackend(listed, backend.capability, backend.name) : undefined;
            const state = backendState(backend);
            const approval = backend.local ? "local" : approvalOf(listed, unlisted !== null, backend.capability, backend.name);
            const shownApproval = approval === "all" || approval === "local" ? undefined : approval;
            const sends = row?.senders.find((sender) => sender.capability === backend.capability && sender.backend === backend.name)?.sends ?? [];
            const missing = row ? sends.filter((one) => !row.approved.includes(one)) : [];
            const why =
              state.kind === "no-key"
                ? words.keyless
                : approval === "none" && row
                  ? words.notApprovedLine(nameOf(row))
                  : approval === "part" && row
                    ? words.inPartLine(nameOf(row), receives(missing))
                    : approval === "unknown"
                      ? words.unknownLine
                      : null;
            const line = [backendLine(backend), why].filter(Boolean).join(" · ");
            return (
              <ModelRow
                key={`${backend.capability}/${backend.name}`}
                name={backend.name}
                line={line}
                state={state}
                approval={shownApproval}
                focused={target === backend}
                onApprove={row ? () => review("approve", row) : undefined}
                onHowToAdd={() => setHelping(true)}
              />
            );
          })}
          <div class="model-row model-row--another">
            <div class="model-row__main">
              <span class="model-row__text">
                <span class="model-row__name">{words.another}</span>
                <span class="model-row__line">{words.anotherLine}</span>
              </span>
              <span class="model-row__end">
                <button type="button" class="button button--second model-row__button" onClick={() => setHelping(true)}>
                  {words.howTo}
                </button>
              </span>
            </div>
          </div>
        </section>
      </div>
      {helping ? (
        <section class="models-help" aria-labelledby="models-help">
          <h2 id="models-help" class="models-panel__title">
            {words.help.title}
          </h2>
          <p>{words.help.key(spend?.config ?? "")}</p>
          <p>{words.help.signIn}</p>
          <p class="models-help__guide">{words.help.guide}</p>
          <button type="button" class="button button--second" onClick={() => setHelping(false)}>
            {words.help.close}
          </button>
        </section>
      ) : null}
      {unlisted ? (
        <p class="models-page__problem" role="alert">
          {words.egress.unread} {unlisted}
        </p>
      ) : (
        <Recipients recipients={recipientsOf(listed?.recipients ?? [])} onApprove={(key) => openOn("approve", key)} onRevoke={(key) => openOn("revoke", key)} />
      )}
      {pickAgain ? (
        <p class="models-page__problem" role="alert" tabIndex={-1} ref={pickAgainAt}>
          {pickAgain}
        </p>
      ) : null}
      {said ? (
        <p class="models-page__said" role="status">
          {said}
        </p>
      ) : null}
      <AllowanceRow
        spend={spend}
        onChange={() => {
          setSaid(null);
          setChanging(true);
        }}
      />
      {dialog ? <EgressDialog asked={dialog} file={file} onCancel={() => setDialog(null)} onConfirm={confirm} /> : null}
      {changing ? (
        <AllowanceDialog
          client={client}
          spend={spend}
          onClose={() => setChanging(false)}
          onDone={(done) => {
            setChanging(false);
            setSaid(done);
            again();
            client.settled();
          }}
        />
      ) : null}
    </div>
  );
}
