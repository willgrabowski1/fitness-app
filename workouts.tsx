import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useSQLiteContext } from "expo-sqlite";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";

import { Text, View } from "@/components/Themed";

type TemplateRow = {
  id: string;
  name: string;
  updated_at_ms: number;
  exerciseCount: number;
};

function uid(prefix = "id") {
  return `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

export default function WorkoutsScreen() {
  const db = useSQLiteContext();
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [status, setStatus] = useState<string>("");

  const loadTemplates = useCallback(async () => {
    const rows = await db.getAllAsync<TemplateRow>(
      `
      SELECT
        t.id,
        t.name,
        t.updated_at_ms,
        (SELECT COUNT(*) FROM template_exercises te WHERE te.template_id = t.id) AS exerciseCount
      FROM workout_templates t
      ORDER BY t.updated_at_ms DESC;
      `
    );
    setTemplates(rows);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadTemplates().catch((e) => setStatus(String(e)));
    }, [loadTemplates])
  );

  const createSampleWorkout = useCallback(async () => {
    setStatus("");
    const now = Date.now();

    // Grab 3 exercises from the seeded catalog
    const ex = await db.getAllAsync<{ id: string }>(
      `SELECT id FROM exercises ORDER BY name LIMIT 3;`
    );
    if (ex.length < 3) {
      setStatus("Not enough exercises seeded to create a sample workout.");
      return;
    }

    const templateId = uid("tmpl");

    await db.execAsync("BEGIN;");
    try {
      await db.runAsync(
        `INSERT INTO workout_templates (id, name, description, is_public, created_at_ms, updated_at_ms)
         VALUES (?, ?, ?, ?, ?, ?);`,
        [templateId, "Sample Workout", "Auto-generated sample", 0, now, now]
      );

      for (let i = 0; i < ex.length; i++) {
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
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
          `,
          [
            teId,
            templateId,
            ex[i].id,
            i + 1,
            "reps",
            3,
            8,
            10,
            null,
            90,
            7,
            9,
            70,
            80,
            null,
            now,
            now,
          ]
        );
      }

      await db.execAsync("COMMIT;");
      await loadTemplates();
    } catch (e) {
      await db.execAsync("ROLLBACK;");
      setStatus(String(e));
    }
  }, [db, loadTemplates]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.container}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Workouts</Text>

          <View style={styles.buttonRow}>
            <Pressable style={styles.button} onPress={() => router.push("/workout/create")}>
              <Text style={styles.buttonText}>New Workout</Text>
            </Pressable>

            <Pressable style={styles.button} onPress={createSampleWorkout}>
              <Text style={styles.buttonText}>Create Sample</Text>
            </Pressable>
          </View>
        </View>

        {!!status && <Text style={styles.status}>{status}</Text>}

        <FlatList
          data={templates}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{item.name}</Text>
              <Text style={styles.cardSub}>
                {item.exerciseCount} exercises • updated{" "}
                {new Date(item.updated_at_ms).toLocaleString()}
              </Text>
            </View>
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>
              No workouts yet. Tap “New Workout” to create one, or “Create Sample”.
            </Text>
          }
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 16, gap: 12 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: { fontSize: 28, fontWeight: "700" },

  buttonRow: { flexDirection: "row", gap: 10 },

  button: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#2f6fed",
  },
  buttonText: { color: "white", fontWeight: "700" },

  status: { color: "#ff5a5a" },
  card: { padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth },
  cardTitle: { fontSize: 18, fontWeight: "700" },
  cardSub: { marginTop: 4, opacity: 0.8 },
  empty: { marginTop: 12, opacity: 0.8 },
});