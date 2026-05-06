import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, router } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";

import { useColorScheme } from "@/components/useColorScheme";
import Colors from "@/constants/Colors";
import { Text, View } from "@/components/Themed";

const DEFAULT_REST_SECONDS = 120;

type Row = {
  session_exercise_id: string;
  position: number;
  exercise_name: string;
  exercise_type: "strength" | "cardio" | "bodyweight";
  set_index: number;
  kind: "strength" | "cardio" | "bodyweight";
  weight: number | null;
  reps: number | null;
  unit: "lb" | "kg" | null;
  seconds: number | null;
  is_completed: 0 | 1;
};

type RestState = {
  is_enabled: 0 | 1;
  default_rest_seconds: number;
  active_until_ms: number | null;
  is_paused: 0 | 1;
  remaining_seconds: number | null;
};

function nowMs() {
  return Date.now();
}

function parseNum(s: string): number | null {
  const trimmed = s.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function fmt(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function uid(prefix = "id") {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

export default function ActiveWorkoutScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const db = useSQLiteContext();

  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? "light"];

  const [workoutName, setWorkoutName] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState("");

  const [rest, setRest] = useState<RestState>({
    is_enabled: 1,
    default_rest_seconds: DEFAULT_REST_SECONDS,
    active_until_ms: null,
    is_paused: 0,
    remaining_seconds: null,
  });

  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const inputTheme = {
    color: theme.text,
    backgroundColor: theme.background,
    borderColor: "#99999966",
  };
  const placeholderColor = `${theme.text}99`;

  const load = useCallback(async () => {
    setStatus("");

    const sess = await db.getFirstAsync<{ name: string; started_at_ms: number }>(
      `SELECT name, started_at_ms FROM workout_sessions WHERE id = ?;`,
      [sessionId]
    );
    if (!sess) throw new Error("Session not found.");
    setWorkoutName(sess.name);

    const r = await db.getFirstAsync<RestState>(
      `
      SELECT
        is_enabled,
        default_rest_seconds,
        active_until_ms,
        is_paused,
        remaining_seconds
      FROM rest_timer_state
      WHERE session_id = ?;
      `,
      [sessionId]
    );
    if (r) setRest(r);

    const data = await db.getAllAsync<Row>(
      `
      SELECT
        se.id AS session_exercise_id,
        se.position,
        e.name AS exercise_name,
        e.type AS exercise_type,
        ls.set_index,
        ls.kind,
        ls.weight, ls.reps, ls.unit,
        ls.seconds,
        ls.is_completed
      FROM session_exercises se
      JOIN exercises e ON e.id = se.exercise_id
      JOIN logged_sets ls ON ls.session_exercise_id = se.id
      WHERE se.session_id = ?
      ORDER BY se.position ASC, ls.set_index ASC;
      `,
      [sessionId]
    );
    setRows(data);
  }, [db, sessionId]);

  useEffect(() => {
    load().catch((e) => setStatus(String(e)));
  }, [load]);

  // Timer ticker (updates UI once per second)
  useEffect(() => {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = setInterval(() => {
      // just trigger re-render if running
      setRest((prev) => ({ ...prev }));
    }, 1000);

    return () => {
      if (tickRef.current) clearInterval(tickRef.current);
    };
  }, []);

  const remainingSeconds = useMemo(() => {
    if (rest.is_paused && rest.remaining_seconds != null) return Math.max(0, rest.remaining_seconds);
    if (rest.active_until_ms == null) return 0;
    return Math.max(0, Math.ceil((rest.active_until_ms - nowMs()) / 1000));
  }, [rest]);

  const persistRest = useCallback(
    async (next: Partial<RestState>) => {
      const merged: RestState = { ...rest, ...next };
      setRest(merged);

      await db.runAsync(
        `
        INSERT INTO rest_timer_state (
          session_id, is_enabled, default_rest_seconds,
          active_until_ms, is_paused, remaining_seconds,
          updated_at_ms
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(session_id) DO UPDATE SET
          is_enabled = excluded.is_enabled,
          default_rest_seconds = excluded.default_rest_seconds,
          active_until_ms = excluded.active_until_ms,
          is_paused = excluded.is_paused,
          remaining_seconds = excluded.remaining_seconds,
          updated_at_ms = excluded.updated_at_ms;
        `,
        [
          sessionId,
          merged.is_enabled,
          merged.default_rest_seconds,
          merged.active_until_ms,
          merged.is_paused,
          merged.remaining_seconds,
          nowMs(),
        ]
      );
    },
    [db, rest, sessionId]
  );

  const startRest = useCallback(
    async (seconds: number) => {
      if (!rest.is_enabled) return;
      await persistRest({
        active_until_ms: nowMs() + seconds * 1000,
        is_paused: 0,
        remaining_seconds: null,
      });
    },
    [persistRest, rest.is_enabled]
  );

  const pauseRest = useCallback(async () => {
    if (rest.is_paused) return;
    const rem = remainingSeconds;
    await persistRest({ is_paused: 1, remaining_seconds: rem, active_until_ms: null });
  }, [persistRest, rest.is_paused, remainingSeconds]);

  const resumeRest = useCallback(async () => {
    if (!rest.is_paused || rest.remaining_seconds == null) return;
    await persistRest({
      is_paused: 0,
      active_until_ms: nowMs() + rest.remaining_seconds * 1000,
      remaining_seconds: null,
    });
  }, [persistRest, rest.is_paused, rest.remaining_seconds]);

  const resetRest = useCallback(async () => {
    await persistRest({ active_until_ms: null, is_paused: 0, remaining_seconds: null });
  }, [persistRest]);

  const add15 = useCallback(async () => {
    const rem = remainingSeconds;
    await startRest(rem + 15);
  }, [remainingSeconds, startRest]);

  const grouped = useMemo(() => {
    const map = new Map<string, { title: string; position: number; kind: Row["kind"]; items: Row[] }>();
    for (const r of rows) {
      const key = r.session_exercise_id;
      if (!map.has(key)) map.set(key, { title: r.exercise_name, position: r.position, kind: r.kind, items: [] });
      map.get(key)!.items.push(r);
    }
    return Array.from(map.entries())
      .map(([session_exercise_id, v]) => ({ session_exercise_id, ...v }))
      .sort((a, b) => a.position - b.position);
  }, [rows]);

  const upsertSet = useCallback(
    async (r: Row, patch: Partial<Row>) => {
      const next: Row = { ...r, ...patch };

      await db.runAsync(
        `
        INSERT INTO logged_sets (
          id, session_exercise_id, set_index, kind,
          weight, reps, unit,
          seconds, distance, distance_unit,
          rpe, percent1rm,
          is_completed, completed_at_ms,
          created_at_ms, updated_at_ms
        ) VALUES (
          ?, ?, ?, ?,
          ?, ?, ?,
          ?, NULL, NULL,
          NULL, NULL,
          ?, ?,
          ?, ?
        )
        ON CONFLICT(session_exercise_id, set_index) DO UPDATE SET
          kind = excluded.kind,
          weight = excluded.weight,
          reps = excluded.reps,
          unit = excluded.unit,
          seconds = excluded.seconds,
          is_completed = excluded.is_completed,
          completed_at_ms = excluded.completed_at_ms,
          updated_at_ms = excluded.updated_at_ms;
        `,
        [
          `set_${nowMs()}_${Math.random().toString(16).slice(2)}`,
          next.session_exercise_id,
          next.set_index,
          next.kind,
          next.weight,
          next.reps,
          next.unit,
          next.seconds,
          next.is_completed,
          next.is_completed ? nowMs() : null,
          nowMs(),
          nowMs(),
        ]
      );

      setRows((prev) =>
        prev.map((x) =>
          x.session_exercise_id === next.session_exercise_id && x.set_index === next.set_index ? next : x
        )
      );
    },
    [db]
  );

  const toggleComplete = useCallback(
    async (r: Row) => {
      const to = r.is_completed ? 0 : 1;
      await upsertSet(r, { is_completed: to });
      if (to === 1) {
        await startRest(rest.default_rest_seconds || DEFAULT_REST_SECONDS);
      }
    },
    [rest.default_rest_seconds, startRest, upsertSet]
  );

  const addSet = useCallback(
    async (sessionExerciseId: string, kind: Row["kind"]) => {
      setStatus("");
      const now = nowMs();

      // find next index
      const currentMax = rows
        .filter((x) => x.session_exercise_id === sessionExerciseId)
        .reduce((m, x) => Math.max(m, x.set_index), 0);
      const nextIndex = currentMax + 1;

      await db.runAsync(
        `
        INSERT INTO logged_sets (
          id, session_exercise_id, set_index, kind,
          weight, reps, unit,
          seconds, distance, distance_unit,
          rpe, percent1rm,
          is_completed, completed_at_ms,
          created_at_ms, updated_at_ms
        ) VALUES (?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, ?, ?);
        `,
        [uid("set"), sessionExerciseId, nextIndex, kind, now, now]
      );

      // Update UI locally (so it appears immediately)
      setRows((prev) => [
        ...prev,
        {
          session_exercise_id: sessionExerciseId,
          position: prev.find((p) => p.session_exercise_id === sessionExerciseId)?.position ?? 0,
          exercise_name: prev.find((p) => p.session_exercise_id === sessionExerciseId)?.exercise_name ?? "",
          exercise_type: prev.find((p) => p.session_exercise_id === sessionExerciseId)?.exercise_type ?? "strength",
          set_index: nextIndex,
          kind,
          weight: null,
          reps: null,
          unit: null,
          seconds: null,
          is_completed: 0,
        } as Row,
      ]);
    },
    [db, rows]
  );

  const finish = useCallback(async () => {
    setStatus("");
    const ended = nowMs();

    const sess = await db.getFirstAsync<{ started_at_ms: number }>(
      `SELECT started_at_ms FROM workout_sessions WHERE id = ?;`,
      [sessionId]
    );
    const started = sess?.started_at_ms ?? ended;
    const durationSeconds = Math.max(0, Math.round((ended - started) / 1000));

    await db.runAsync(
      `
      UPDATE workout_sessions
      SET ended_at_ms = ?, duration_seconds = ?, updated_at_ms = ?
      WHERE id = ?;
      `,
      [ended, durationSeconds, ended, sessionId]
    );

    router.back();
  }, [db, sessionId]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.container}>
        <View style={styles.header}>
          <View style={{ gap: 4 }}>
            <Text style={styles.title}>{workoutName || "Workout"}</Text>
            <Text style={{ opacity: 0.8 }}>
              Rest: {remainingSeconds > 0 ? fmt(remainingSeconds) : "Ready"}
            </Text>
          </View>

          <Pressable style={styles.finishBtn} onPress={finish}>
            <Text style={styles.finishText}>Finish</Text>
          </Pressable>
        </View>

        {/* Timer controls */}
        <View style={styles.timerRow}>
          <Pressable style={styles.timerBtn} onPress={resetRest}>
            <Text style={styles.timerBtnText}>Reset</Text>
          </Pressable>
          <Pressable style={styles.timerBtn} onPress={add15}>
            <Text style={styles.timerBtnText}>+15s</Text>
          </Pressable>
          {rest.is_paused ? (
            <Pressable style={styles.timerBtn} onPress={resumeRest}>
              <Text style={styles.timerBtnText}>Resume</Text>
            </Pressable>
          ) : (
            <Pressable style={styles.timerBtn} onPress={pauseRest}>
              <Text style={styles.timerBtnText}>Pause</Text>
            </Pressable>
          )}
          <Pressable style={styles.timerBtn} onPress={() => startRest(rest.default_rest_seconds || DEFAULT_REST_SECONDS)}>
            <Text style={styles.timerBtnText}>Start 2:00</Text>
          </Pressable>
        </View>

        {!!status && <Text style={styles.status}>{status}</Text>}

        <FlatList
          data={grouped}
          keyExtractor={(g) => g.session_exercise_id}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <View style={styles.exerciseCard}>
              <View style={styles.exerciseHeader}>
                <Text style={styles.exerciseTitle}>
                  {item.position}. {item.title}
                </Text>
                <Pressable style={styles.smallAddBtn} onPress={() => addSet(item.session_exercise_id, item.kind)}>
                  <Text style={styles.smallAddBtnText}>+ Set</Text>
                </Pressable>
              </View>

              {item.items.map((r) => (
                <View key={`${r.session_exercise_id}_${r.set_index}`} style={styles.setRow}>
                  <Text style={styles.setLabel}>Set {r.set_index}</Text>

                  <TextInput
                    style={[styles.input, inputTheme]}
                    placeholder="Weight"
                    placeholderTextColor={placeholderColor}
                    selectionColor={theme.tint}
                    keyboardType="numeric"
                    defaultValue={r.weight?.toString() ?? ""}
                    onEndEditing={(e) =>
                      upsertSet(r, {
                        weight: parseNum(e.nativeEvent.text),
                        unit: r.unit ?? "lb",
                      })
                    }
                  />
                  <TextInput
                    style={[styles.input, inputTheme]}
                    placeholder="Reps"
                    placeholderTextColor={placeholderColor}
                    selectionColor={theme.tint}
                    keyboardType="numeric"
                    defaultValue={r.reps?.toString() ?? ""}
                    onEndEditing={(e) => upsertSet(r, { reps: parseNum(e.nativeEvent.text) })}
                  />

                  <Pressable
                    style={[styles.checkBtn, r.is_completed ? styles.checkBtnOn : null]}
                    onPress={() => toggleComplete(r)}
                  >
                    <Text style={styles.checkText}>{r.is_completed ? "✓" : ""}</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 16, gap: 12 },

  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 22, fontWeight: "900" },
  finishBtn: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: "#2f6fed" },
  finishText: { color: "white", fontWeight: "900" },

  timerRow: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  timerBtn: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: "#44444444" },
  timerBtnText: { fontWeight: "900" },

  status: { color: "#ff5a5a" },

  exerciseCard: { padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, marginBottom: 12, gap: 10 },
  exerciseHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  exerciseTitle: { fontSize: 18, fontWeight: "900" },

  smallAddBtn: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: "#2f6fed" },
  smallAddBtnText: { color: "white", fontWeight: "900" },

  setRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  setLabel: { width: 52, opacity: 0.85 },

  input: {
    width: 90,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },

  checkBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  checkBtnOn: { backgroundColor: "#2f6fed" },
  checkText: { color: "white", fontWeight: "900" },
});