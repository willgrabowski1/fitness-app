import { useCallback, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { router } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { SafeAreaView } from "react-native-safe-area-context";

import { Text, View } from "@/components/Themed";
import { getActiveSession } from "@/db/sessions";

export default function TrackScreen() {
  const db = useSQLiteContext();
  const [active, setActive] = useState<{ id: string; name: string } | null>(null);
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    setStatus("");
    const s = await getActiveSession(db);
    setActive(s ? { id: s.id, name: s.name } : null);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load().catch((e) => setStatus(String(e)));
    }, [load])
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.container}>
        <Text style={styles.title}>Track</Text>

        {!!status && <Text style={styles.status}>{status}</Text>}

        {active ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Resume workout</Text>
            <Text style={styles.cardSub}>{active.name}</Text>

            <Pressable
              style={styles.primaryBtn}
              onPress={() =>
                router.push({
                  pathname: "/workout/[sessionId]",
                  params: { sessionId: active.id },
                })
              }
            >
              <Text style={styles.primaryText}>Resume</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={{ opacity: 0.8 }}>No active workout right now.</Text>
        )}

        <Pressable style={styles.primaryBtn} onPress={() => router.push("/workout/start")}>
          <Text style={styles.primaryText}>Start Workout</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 16, gap: 12 },
  title: { fontSize: 28, fontWeight: "700" },
  status: { color: "#ff5a5a" },
  card: { padding: 14, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, gap: 8 },
  cardTitle: { fontSize: 18, fontWeight: "700" },
  cardSub: { opacity: 0.85 },
  primaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: "#2f6fed",
    alignItems: "center",
  },
  primaryText: { color: "white", fontWeight: "800" },
});