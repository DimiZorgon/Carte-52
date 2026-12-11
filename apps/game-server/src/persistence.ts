import type { SupabaseClient } from '@supabase/supabase-js';
import type { ServerGameState } from '@carte52/shared';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function toNullableUuid(value: string | null | undefined): string | null {
  if (!value || !UUID_REGEX.test(value)) {
    return null;
  }
  return value;
}

export interface PersistMatchParams {
  supabaseAdmin: SupabaseClient | null;
  state: ServerGameState;
  startedAt: Date;
  endedAt?: Date;
}

export async function persistMatchResult(
  params: PersistMatchParams,
): Promise<string | null> {
  const { supabaseAdmin, state, startedAt, endedAt = new Date() } = params;

  if (!supabaseAdmin) {
    return null;
  }

  const rightDistanceById = new Map(
    (state.roundResults ?? []).map((r) => [r.playerId, r.rightDistance]),
  );

  const rankedPlayers = [...state.players].sort((a, b) => {
    if (a.totalScore !== b.totalScore) {
      return a.totalScore - b.totalScore;
    }
    const aLast = a.lastRoundFinalScore ?? 0;
    const bLast = b.lastRoundFinalScore ?? 0;
    if (aLast !== bLast) {
      return aLast - bLast;
    }
    if (a.hand.length !== b.hand.length) {
      return a.hand.length - b.hand.length;
    }
    return (rightDistanceById.get(a.id) ?? 0) - (rightDistanceById.get(b.id) ?? 0);
  });

  const rankById = new Map(rankedPlayers.map((p, idx) => [p.id, idx + 1]));

  const winnerPlayer = state.players.find((p) => p.id === state.winnerId);
  const pWinnerId =
    winnerPlayer && !winnerPlayer.isBot ? toNullableUuid(winnerPlayer.id) : null;

  const pParticipants = state.players.map((p) => ({
    player_id: p.isBot ? null : toNullableUuid(p.id),
    display_name: p.name,
    is_bot: p.isBot,
    bot_difficulty: p.isBot ? (p.botDifficulty ?? 'MEDIUM') : null,
    seat_index: p.seatIndex,
    final_score: p.totalScore,
    rank: rankById.get(p.id) ?? p.seatIndex + 1,
    stops_called: p.stopsCalledInMatch,
    stops_succeeded: p.stopsSucceededInMatch,
  }));

  const { data, error } = await supabaseAdmin.rpc('record_match_result', {
    p_room_code: state.roomCode,
    p_mode: state.config.mode,
    p_target_score:
      state.config.mode === 'TARGET_SCORE' ? state.config.targetScore : null,
    p_rounds_played: Math.max(1, state.roundNumber),
    p_winner_id: pWinnerId,
    p_started_at: startedAt.toISOString(),
    p_ended_at: endedAt.toISOString(),
    p_participants: pParticipants,
  });

  if (error) {
    console.error('[persistence] record_match_result RPC failed:', error);
    return null;
  }

  return typeof data === 'string' ? data : null;
}
