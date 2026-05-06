import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, StyleSheet } from "react-native";
import { router } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";

import { Text, View } from "@/components/Themed";
import { createSessionFromTemplate } from "@/db/sessions";

type TemplateRow = {
  id: string;
  name: string;
  exerciseCount: number;
  updated_at_ms: number;
};

export default function StartWorkoutScreen() {
  const db = useSQLiteContext();
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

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

  useEffect(() => {
    loadTemplates().catch((e) => setStatus(String(e)));
  }, [loadTemplates]);

  const start = useCallback(
    async (templateId: string) => {
      setStatus("");
      setBusyId(templateId);
      try {
        const sessionId = await createSessionFromTemplate(db, templateId);
        router.replace(`/workout/${sessionId}`);
      } catch (e) {
        setStatus(String(e));
      } finally {
        setBusyId(null);
      }
    },
    [db]
  );

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Start Workout</Text>
      {!!status && <Text style={styles.status}>{status}</Text>}

      <FlatList
        data={templates}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => start(item.id)} disabled={busyId !== null}>
            <Text style={styles.cardTitle}>
              {item.name} {busyId === item.id ? "…" : ""}
            </Text>
            <Text style={styles.cardSub}>
              {item.exerciseCount} exercises • updated {new Date(item.updated_at_ms).toLocaleString()}
            </Text>
          </Pressable>
        )}
        ListEmptyComponent={
          <Text style={{ opacity: 0.8 }}>
            No templates yet. Go to Workouts and create one (or Create Sample).
          </Text>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16, gap: 12 },
  title: { fontSize: 28, fontWeight: "700" },
  status: { color: "#ff5a5a" },
  card: { padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, gap: 6, marginBottom: 10 },
  cardTitle: { fontSize: 18, fontWeight: "700" },
  cardSub: { opacity: 0.85 },
});