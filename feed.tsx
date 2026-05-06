import { Text, View } from "@/components/Themed";

export default function FeedScreen() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: 24, fontWeight: "700" }}>Feed</Text>
      <Text style={{ marginTop: 8, opacity: 0.8 }}>Next: mock posts + like/dislike</Text>
    </View>
  );
}