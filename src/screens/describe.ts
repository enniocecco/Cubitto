/**
 * What the screens say about a torrent, in words. Kept apart from how it is
 * drawn: the same sentence is read by the eyes and by the screen reader.
 */
import type { TorrentDetails } from '@/session/session';
import type { Torrent } from '@/domain/library';
import { readTiles, type PieceMap, type Rest } from '@/domain/pieces';
import {
  duration,
  integer,
  noValue,
  percent,
  progressOf,
  ratio,
  size,
  speed,
} from '@/domain/format';
import { isComplete, toneOf, type Status, type Tone } from '@/domain/status';
import type { Strings } from '@/i18n';

const joined = (...parts: (string | null)[]) =>
  parts.filter((part) => part !== null && part !== noValue).join(' · ');

function connected({ num_seeds, num_leechs }: Torrent, { common }: Strings): string {
  return num_seeds > 0 ? common.seeds(num_seeds) : common.peers(num_leechs);
}

function progressText(torrent: Torrent, strings: Strings, separator?: string): string {
  return progressOf(torrent.completed, torrent.size, strings.numbers, separator);
}

export type CardText = {
  /** The first words, in the colour of the status. */
  lead: string;
  rest: string;
  /** Next to the blocks: the second part stands out. */
  foot: readonly [string, string];
};

export function cardText(
  torrent: Torrent,
  status: Status,
  pieces: PieceMap | undefined,
  strings: Strings,
): CardText {
  const { numbers, card, common } = strings;
  const lead = strings.status[status];
  const done = `${percent(torrent.progress)}%`;
  const progress = [`${progressText(torrent, strings)} · `, done] as const;
  switch (status) {
    case 'downloading':
      return {
        lead: speed(torrent.dlspeed, numbers),
        rest: joined(duration(torrent.eta, numbers), connected(torrent, strings)),
        foot: progress,
      };
    case 'waiting':
      return { lead, rest: connected(torrent, strings), foot: progress };
    case 'metadata':
      return { lead, rest: connected(torrent, strings), foot: ['', ''] };
    case 'blocked':
      return { lead, rest: missingPieces(pieces, strings), foot: progress };
    case 'checking':
    case 'moving':
      return { lead, rest: size(torrent.size, numbers), foot: ['', done] };
    case 'queued':
    case 'stopped':
      return { lead, rest: progressText(torrent, strings, common.of), foot: ['', done] };
    case 'seeding':
      return {
        lead,
        rest:
          torrent.upspeed > 0
            ? joined(
                card.sending(speed(torrent.upspeed, numbers)),
                common.peers(torrent.num_leechs),
              )
            : card.readyToSend,
        foot: [`${card.ratio} `, ratio(torrent.ratio, numbers)],
      };
    case 'finished':
      return {
        lead,
        rest: card.notSending,
        foot: [`${card.ratio} `, ratio(torrent.ratio, numbers)],
      };
    case 'missingFiles':
      return { lead, rest: card.filesMissing, foot: ['', card.check] };
    case 'error':
      return { lead, rest: card.seeLog, foot: ['', card.check] };
  }
}

function missingPieces(pieces: PieceMap | undefined, { card, numbers }: Strings): string {
  const missing = pieces?.unavailable ?? null;
  if (!missing) return card.somePiecesMissing;
  return missing === 1 ? card.missingPiece : card.missingPieces(integer(missing, numbers));
}

export function statusLine(torrent: Torrent, status: Status, strings: Strings): string {
  const { card, numbers } = strings;
  const name = strings.status[status];
  const progress = progressText(torrent, strings, strings.common.of);
  switch (status) {
    case 'downloading': {
      const time = duration(torrent.eta, numbers);
      return joined(name, progress, time === noValue ? null : card.timeLeft(time));
    }
    case 'metadata':
      return joined(name, connected(torrent, strings));
    case 'seeding':
      return joined(
        name,
        torrent.upspeed > 0 ? card.sending(speed(torrent.upspeed, numbers)) : card.readyToSend,
      );
    case 'finished':
      return joined(name, card.notSending);
    case 'missingFiles':
      return joined(name, card.filesMissing);
    case 'error':
      return name;
    default:
      return joined(name, progress);
  }
}

export type Stat = { name: string; value: string; tone?: Tone; isMono?: boolean };

/** Always four, the ones that matter in that moment. */
export function statsOf(
  torrent: Torrent,
  status: Status,
  pieces: PieceMap | undefined,
  details: TorrentDetails | null,
  host: string,
  strings: Strings,
): readonly Stat[] {
  const { stats } = strings.detail;
  const { numbers, common } = strings;
  const tone = toneOf(status);
  const done = { name: stats.done, value: `${percent(torrent.progress)}%` };
  const downloaded = { name: stats.downloaded, value: progressText(torrent, strings) };
  const incoming = { name: stats.speed, value: speed(torrent.dlspeed, numbers) };
  switch (status) {
    case 'blocked': {
      const missing = pieces?.unavailable ?? null;
      return [
        { ...done, tone },
        downloaded,
        {
          name: stats.missingPieces,
          value: missing === null ? noValue : integer(missing, numbers),
          tone,
        },
        incoming,
      ];
    }
    case 'seeding':
    case 'finished':
      return [
        { name: stats.sending, value: speed(torrent.upspeed, numbers), tone },
        { name: stats.peers, value: integer(torrent.num_seeds + torrent.num_leechs, numbers) },
        { name: stats.ratio, value: ratio(torrent.ratio, numbers) },
        { name: stats.status, value: strings.status[status], tone },
      ];
    case 'missingFiles':
    case 'error':
      return [
        { name: stats.status, value: strings.status[status], tone },
        {
          name: stats.cause,
          value: status === 'error' ? strings.detail.causeUnknown : strings.detail.causeMissing,
        },
        { name: stats.server, value: host, isMono: true },
        { name: stats.action, value: strings.detail.actionCheck },
      ];
    case 'stopped':
    case 'queued':
      return [done, downloaded, { name: stats.status, value: strings.status[status] }, incoming];
    default: {
      const average = details ? speed(details.properties.dl_speed_avg, numbers) : noValue;
      const { num_seeds: seeds, num_leechs: others } = torrent;
      return [
        { ...incoming, tone },
        { name: stats.average, value: average },
        {
          name: stats.sources,
          value:
            seeds > 0 && others > 0
              ? `${common.seeds(seeds)} · ${common.peers(others)}`
              : connected(torrent, strings),
        },
        { name: stats.left, value: duration(torrent.eta, numbers) },
      ];
    }
  }
}

export type Warning = { tone: Tone; title: string; text: string };

export function warningOf(
  torrent: Torrent,
  status: Status,
  pieces: PieceMap | undefined,
  details: TorrentDetails | null,
  host: string,
  strings: Strings,
): Warning | null {
  const { detail, numbers } = strings;
  switch (status) {
    case 'blocked': {
      const missing = pieces?.unavailable ?? null;
      const text = detail.blockedText(size(torrent.amount_left, numbers));
      return {
        tone: 'stall',
        title: !missing
          ? detail.blockedTitleUnknown
          : missing === 1
            ? detail.blockedTitleOne
            : detail.blockedTitle(integer(missing, numbers)),
        text: pieces && missing === null ? `${text} ${detail.blockedOldServer}` : text,
      };
    }
    case 'missingFiles':
      return {
        tone: 'error',
        title: detail.missingTitle,
        text: detail.missingText(details?.properties.save_path || '…', host),
      };
    case 'error':
      return { tone: 'error', title: detail.errorTitle, text: detail.errorText };
    default:
      return null;
  }
}

export type LegendItem = { kind: 'have' | 'partial' | Rest; text: string };

/** Only what can be seen in the map. */
export function legendOf(
  torrent: Torrent,
  status: Status,
  pieces: PieceMap,
  strings: Strings,
): readonly LegendItem[] {
  const { legend } = strings.detail;
  if (status === 'missingFiles') return [{ kind: 'unavailable', text: legend.notOnDisk }];
  const tiles = readTiles(pieces.detail ?? '');
  const shows = (rest: Rest) => tiles.some((tile) => tile.level < 4 && tile.rest === rest);
  const items: LegendItem[] = [{ kind: 'have', text: legend.have(percent(torrent.progress)) }];
  if (tiles.some((tile) => tile.level > 0 && tile.level < 4)) {
    items.push({ kind: 'partial', text: legend.partial });
  }
  if (shows('arriving')) items.push({ kind: 'arriving', text: legend.arriving });
  if (shows('unavailable')) {
    const missing = integer(pieces.unavailable ?? 0, strings.numbers);
    items.push({ kind: 'unavailable', text: legend.unavailable(missing) });
  }
  if (shows('empty')) {
    items.push({ kind: 'empty', text: isComplete(torrent) ? legend.leftOut : legend.missing });
  }
  return items;
}
