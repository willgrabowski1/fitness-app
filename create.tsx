import { useMemo, useState, useCallback } from "react";
import { FlatList, Pressable, StyleSheet, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useColorScheme } from "@/components/useColorScheme";
import Colors from "@/constants/Colors";

import { Text, View } from "@/components/Themed";

type ExerciseRow = {
  id: string;
  name: string;
  type: "strength" | "cardio" | "bodyweight";
};

function uid(prefix = "id") {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

export default function CreateWorkoutScreen() {
  const db = useSQLiteContext();
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? "light"];

  const [workoutName, setWorkoutName] = useState("");
  const [query, setQuery] = useState("");
  const [allExercises, setAllExercises] = useState<ExerciseRow[]>([]);
  const [selected, setSelected] = useState<ExerciseRow[]>([]);
  const [status, setStatus] = useState("");

  // Load exercises once
  useState(() => {
    (async () => {
      const rows = await db.getAllAsync<ExerciseRow>(
        `SELECT id, name, type FROM exercises ORDER BY name ASC;`
      );
      setAllExercises(rows);
    })().catch((e) => setStatus(String(e)));
  });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allExercises;
    return allExercises.filter((e) => e.name.toLowerCase().includes(q));
  }, [allExercises, query]);

  const selectedIds = useMemo(() => new Set(selected.map((s) => s.id)), [selected]);

  const inputTheme = {
    color: theme.text,
    backgroundColor: theme.background,
    borderColor: "#99999966",
  };
  const placeholderColor = `${theme.text}99`;

  const addExercise = useCallback((ex: ExerciseRow) => {
    setSelected((prev) => (prev.find((p) => p.id === ex.id) ? prev : [...prev, ex]));
  }, []);

  const removeExercise = useCallback((id: string) => {
    setSelected((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const save = useCallback(async () => {
    setStatus("");
    const name = workoutName.trim();
    if (!name) {
      setStatus("Please enter a workout name.");
      return;
    }
    if (selected.length === 0) {
      setStatus("Please add at least one exercise.");
      return;
    }

    const now = Date.now();
    const templateId = uid("tmpl");

    await db.execAsync("BEGIN;");
    try {
      await db.runAsync(
        `
        INSERT INTO workout_templates (id, name, description, is_public, created_at_ms, updated_at_ms)
        VALUES (?, ?, NULL, 0, ?, ?);
        `,
        [templateId, name, now, now]
      );

      // Default: scheme_kind=open, sets=1 (we add more sets during the session)
      for (let i = 0; i < selected.length; i++) {
        const teId = uid("te");
        await db.runAsync(
          `
          INSERT INTO template_exercises (
            id, template_id, exercise_id, position,
            scheme_kind, sets, reps_min, reps_max, time_seconds,
            rest_seconds,
            target_rpe_min, target_rpe_max,
            target_pct1rm_min, target_pct1rm_max,
            notes,
            created_at_ms, updated_at_ms
          ) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?, NULL, NULL, NULL, NULL, NULL, ?, ?);
          `,
          [teId, templateId, selected[i].id, i + 1, "open", 1, 120, now, now]
        );
      }

      await db.execAsync("COMMIT;");
      router.back();
    } catch (e) {
      await db.execAsync("ROLLBACK;");
      setStatus(String(e));
    }
  }, [db, selected, workoutName]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.container}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Create Workout</Text>
          <Pressable style={styles.primaryBtn} onPress={save}>
            <Text style={styles.primaryText}>Save</Text>
          </Pressable>
        </View>

        {!!status && <Text style={styles.status}>{status}</Text>}

        <TextInput
          style={[styles.nameInput, inputTheme]}
          placeholder="Workout name (e.g., Push Day)"
          placeholderTextColor={placeholderColor}
          selectionColor={theme.tint}
          value={workoutName}
          onChangeText={setWorkoutName}
        />

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Selected exercises</Text>
          {selected.length === 0 ? (
            <Text style={{ opacity: 0.8 }}>None yet. Add some from the list below.</Text>
          ) : (
            selected.map((s, idx) => (
              <View key={s.id} style={styles.selectedRow}>
                <Text style={{ fontWeight: "700" }}>
                  {idx + 1}. {s.name}
                </Text>
                <Pressable onPress={() => removeExercise(s.id)} style={styles.smallBtn}>
                  <Text style={styles.smallBtnText}>Remove</Text>
                </Pressable>
              </View>
            ))
          )}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Add exercises</Text>
          <TextInput
            style={[styles.searchInput, inputTheme]}
            placeholder="Search exercises"
            placeholderTextColor={placeholderColor}
            selectionColor={theme.tint}
            value={query}
            onChangeText={setQuery}
          />

          <FlatList
            data={filtered}
            keyExtractor={(i) => i.id}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => {
              const already = selectedIds.has(item.id);
              return (
                <Pressable
                  style={[styles.exerciseRow, already ? styles.exerciseRowDisabled : null]}
                  onPress={() => addExercise(item)}
                  disabled={already}
                >
                  <Text style={{ fontWeight: "700" }}>{item.name}</Text>
                  <Text style={{ opacity: 0.75 }}>{already ? "Added" : "Tap to add"}</Text>
                </Pressable>
              );
            }}
            contentContainerStyle={{ paddingBottom: 24 }}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 16, gap: 12 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 26, fontWeight: "800" },
  status: { color: "#ff5a5a" },

  primaryBtn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: "#2f6fed" },
  primaryText: { color: "white", fontWeight: "900" },

  nameInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  section: { gap: 8 },
  sectionTitle: { fontSize: 16, fontWeight: "800" },

  selectedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
  },
  smallBtn: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10, backgroundColor: "#44444444" },
  smallBtnText: { fontWeight: "800" },

  searchInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  exerciseRow: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    marginBottom: 10,
    gap: 4,
  },
  exerciseRowDisabled: { opacity: 0.55 },
});