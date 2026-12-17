import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { useEffect } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS } from "../../constants/colors";
import { useAppTheme } from "../../constants/theme";
import { FONTS } from "../../constants/typography";
import { syncOfflineReports } from "../../utils/offlineSync";

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { colors, darkMode } = useAppTheme();
  const bottomPad = Platform.OS === "ios" ? Math.max(insets.bottom, 20) : Math.max(insets.bottom, 10);

  useEffect(() => {
    syncOfflineReports();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        syncOfflineReports();
      }
    });
    return () => sub.remove();
  }, []);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarAllowFontScaling: false,
        tabBarStyle: {
          backgroundColor: colors.tabBg,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 6,
          paddingHorizontal: 4,
          elevation: 10,
          shadowColor: COLORS.shadow,
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.08,
          shadowRadius: 12,
        },
        tabBarActiveTintColor: darkMode ? '#4ADE80' : colors.forest,
        tabBarInactiveTintColor: colors.muted,
        tabBarItemStyle: {
          paddingHorizontal: 0,
        },
        tabBarLabelStyle: {
          fontSize: 9.5,
          fontFamily: FONTS.semiBold,
          letterSpacing: -0.2,
          marginTop: 2,
        },
      }}
    >
      {/* 1. Home Screen */}
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "home" : "home-outline"}
              size={21}
              color={typeof color === "string" ? color : "#7A8A80"}
            />
          ),
        }}
      />

      {/* 2. My Reports Screen */}
      <Tabs.Screen
        name="my-reports"
        options={{
          title: "My Reports",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "document-text" : "document-text-outline"}
              size={21}
              color={typeof color === "string" ? color : "#7A8A80"}
            />
          ),
        }}
      />

      {/* 3. Center Elevated FAB: Report */}
      <Tabs.Screen
        name="report"
        options={{
          title: "Report",
          tabBarLabel: () => null,
          tabBarIcon: ({ focused }) => (
            <View style={styles.fabWrap}>
              <View style={[styles.fabCircle, focused && styles.fabCircleActive]}>
                <Ionicons name="add" size={28} color="#FFFFFF" />
              </View>
            </View>
          ),
        }}
      />

      {/* 4. Public Advisories */}
      <Tabs.Screen
        name="announcements"
        options={{
          title: "Advisories",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "megaphone" : "megaphone-outline"}
              size={21}
              color={typeof color === "string" ? color : "#7A8A80"}
            />
          ),
        }}
      />

      {/* 5. Community Stats Dashboard */}
      <Tabs.Screen
        name="dashboard"
        options={{
          title: "Stats",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "bar-chart" : "bar-chart-outline"}
              size={21}
              color={typeof color === "string" ? color : "#7A8A80"}
            />
          ),
        }}
      />

      {/* 6. Settings */}
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? "settings" : "settings-outline"}
              size={21}
              color={typeof color === "string" ? color : "#7A8A80"}
            />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  fabWrap: {
    top: -12,
    alignItems: "center",
    justifyContent: "center",
  },
  fabCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.forest,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: COLORS.shadow,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 8,
    borderWidth: 3.5,
    borderColor: COLORS.tabBg,
  },
  fabCircleActive: {
    backgroundColor: COLORS.forestDark,
    transform: [{ scale: 1.06 }],
  },
});
