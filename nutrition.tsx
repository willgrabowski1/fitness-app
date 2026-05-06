import { Text, View } from "@/components/Themed";

export default function NutritionScreen() {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: 24, fontWeight: "700" }}>Nutrition</Text>
      <Text style={{ marginTop: 8, opacity: 0.8 }}>Next: macro goals + add meal</Text>
    </View>
  );
}