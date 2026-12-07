import { Fragment } from "react";
import { PlayerScoreRow } from "../components/match/PlayerScoreRow";
import { ScorecardTableHeader } from "../components/match/ScorecardTableHeader";
import { TeamScoreRow } from "../components/match/TeamScoreRow";
import {
  strokes,
  type Entrant,
  type Group,
  type HoleCard,
  type Invitational,
  type Schedule,
} from "./data";

function total(scores: (number | null)[]) {
  const played = scores.filter((score): score is number => score !== null);
  return played.length ? played.reduce((sum, score) => sum + score, 0) : null;
}

export default function ScoreGrid({
  event,
  schedule,
  group,
  cards,
  editable,
  netView,
  save,
}: {
  event: Invitational;
  schedule: Schedule;
  group: Group;
  cards: Map<number, HoleCard>;
  editable: boolean;
  netView: boolean;
  save: (hole: number, id: string, score: number | null) => void;
}) {
  const holes = [...schedule.course.holes]
    .sort((a, b) => a.number - b.number)
    .map((hole) => ({
      ...hole,
      num: hole.number,
      k: String(hole.number),
      input: {},
    }));
  const pars = holes.map((hole) => hole.par);
  function scoresFor(player: Entrant) {
    return holes.map((hole) => {
      const gross = cards.get(hole.number)?.gross[player.id] ?? null;
      const allowance = strokes(player.index, schedule.course, hole.hcpIndex);
      return {
        gross,
        allowance,
        net: gross === null ? null : gross - allowance,
      };
    });
  }

  return (
    <div className="card overflow-hidden p-0">
      <div
        role="region"
        aria-label="Scrollable 18-hole scorecard"
        tabIndex={0}
        className="overflow-x-auto"
      >
        <table className="w-max min-w-full border-collapse text-center text-sm tabular-nums">
          <caption className="sr-only">
            {netView ? "Individual net" : "Individual gross"} scores and team
            best-ball net scores
          </caption>
          <ScorecardTableHeader
            holes={holes}
            closingHole={null}
            tSeries="tweettweetgolf"
            courseTees={schedule.course.tees}
            showYardage={holes.some(
              (h) => "yards" in h && typeof h.yards === "number" && h.yards > 0,
            )}
            totals={{
              parOut: total(pars.slice(0, 9))!,
              parIn: total(pars.slice(9))!,
              parTotal: total(pars)!,
            }}
          />
          <tbody>
            {group.pairs.map((pairId, index) => {
              const pair = event.pairs.find((p) => p.a === pairId)!;
              const players = [pair.a, pair.b].map((id) =>
                event.roster.find((player) => player.id === id)!,
              );
              const rows = players.map(scoresFor);
              const best = holes.map((_, i) => {
                const a = rows[0][i].net,
                  b = rows[1][i].net;
                return a === null ? b : b === null ? a : Math.min(a, b);
              });
              const color = index === 0 ? "#1d5a22" : "#a10a08";
              const team = index === 0 ? "A" : "B";
              return (
                <Fragment key={pairId}>
                  {players.map((player, pIdx) => {
                    const row = rows[pIdx];
                    const scores = row.map((h) => (netView ? h.net : h.gross));
                    return (
                      <PlayerScoreRow
                        key={player.id}
                        team={team}
                        pIdx={pIdx}
                        label={
                          <span className="block max-w-32 whitespace-normal leading-tight">
                            {player.name}
                          </span>
                        }
                        color={color}
                        holes={holes}
                        isLastOfTeam={pIdx === 1}
                        trackDrives={false}
                        scoreLabel={player.name + (netView ? " net" : " gross")}
                        allowCustomScore
                        getCellValue={(key) => scores[Number(key) - 1] ?? ""}
                        isHoleLocked={(hole) =>
                          netView || !editable || !cards.has(hole)
                        }
                        hasStroke={(i) => row[i].allowance}
                        getDriveValue={() => null}
                        hasSkinWin={() => false}
                        getLowScoreStatus={(key) => {
                          const i = Number(key) - 1;
                          if (row[i].net === null || row[i].net !== best[i])
                            return null;
                          return rows[1 - pIdx][i].net === best[i]
                            ? "tied"
                            : "solo";
                        }}
                        onCellChange={(key, score) =>
                          save(Number(key), player.id, score)
                        }
                        outTotal={total(scores.slice(0, 9))}
                        inTotal={total(scores.slice(9))}
                        totalScore={total(scores)}
                      />
                    );
                  })}
                  <TeamScoreRow
                    team={team}
                    teamName="Best ball · net"
                    teamColor={color}
                    holes={holes}
                    getTeamLowScore={(h) => best[h.num - 1]}
                    outTotal={total(best.slice(0, 9))}
                    inTotal={total(best.slice(9))}
                    totalScore={total(best)}
                  />
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
