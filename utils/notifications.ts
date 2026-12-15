import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform } from 'react-native';

const STORAGE_KEY = 'greenguard_collection_reminder_enabled';
const SCHEDULE_KEY = 'greenguard_truck_schedule';

export interface TruckSchedule {
  day: number; // 0: Sun, 1: Mon, 2: Tue, 3: Wed, 4: Thu, 5: Fri, 6: Sat
  hour: number; // 1-12
  minute: number; // 0-59
  period: 'AM' | 'PM';
}

export const DEFAULT_SCHEDULE: TruckSchedule = {
  day: 5, // Friday
  hour: 7,
  minute: 0,
  period: 'AM',
};

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_NAMES_BISAYA = ['Domingo', 'Lunes', 'Martes', 'Miyerkules', 'Huwebes', 'Biyernes', 'Sabado'];

/**
 * Get stored schedule or fallback to default (Friday 7:00 AM)
 */
export async function getStoredSchedule(): Promise<TruckSchedule> {
  try {
    const val = await AsyncStorage.getItem(SCHEDULE_KEY);
    if (val) {
      return JSON.parse(val);
    }
  } catch (error) {
    console.log('Failed to read stored schedule:', error);
  }
  return DEFAULT_SCHEDULE;
}

/**
 * Save schedule to AsyncStorage
 */
export async function saveStoredSchedule(schedule: TruckSchedule): Promise<boolean> {
  try {
    await AsyncStorage.setItem(SCHEDULE_KEY, JSON.stringify(schedule));
    return true;
  } catch (error) {
    console.log('Failed to save schedule:', error);
    return false;
  }
}

/**
 * Request notification permissions (Safe fallback for Expo Go)
 */
export async function requestNotificationPermission(): Promise<boolean> {
  return true;
}

/**
 * Schedule weekly collection reminders:
 * Saves preference to AsyncStorage and confirms activation.
 */
export async function scheduleWeeklyCollectionReminders(): Promise<boolean> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, 'true');
    return true;
  } catch (error) {
    console.log('Failed to save reminder state:', error);
    return false;
  }
}

/**
 * Cancel the collection reminders
 */
export async function cancelCollectionReminders(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, 'false');
  } catch (error) {
    console.log('Failed to cancel reminders:', error);
  }
}

/**
 * Check if reminder is currently enabled in settings/storage
 */
export async function isReminderEnabled(): Promise<boolean> {
  try {
    const val = await AsyncStorage.getItem(STORAGE_KEY);
    return val === 'true';
  } catch {
    return false;
  }
}

/**
 * Build the localized collection alert title and message.
 */
export function formatCollectionAlert(customSchedule?: TruckSchedule): { title: string; body: string } {
  const sched = customSchedule || DEFAULT_SCHEDULE;
  const dayBisaya = DAY_NAMES_BISAYA[sched.day] || 'Biyernes';
  const minStr = sched.minute > 0 ? `:${sched.minute < 10 ? '0' : ''}${sched.minute}` : ':00';
  const periodText =
    sched.period === 'AM'
      ? sched.hour < 6
        ? 'sa kaadlawon'
        : 'sa buntag'
      : sched.hour >= 6
      ? 'sa gabii'
      : 'sa hapon';

  return {
    title: '🚛 MENRO Buug: Collection Alert',
    body: `Pahinumdom: Koleksyon sa basura matag ${dayBisaya}, alas ${sched.hour}${minStr} ${periodText}. Ipagawas ug i-segregate na ang inyong mga basura! 🌱`,
  };
}

/**
 * Send a test notification alert safely on both mobile and laptop (web).
 * Returns the alert content so web UI can also display an in-app modal fallback.
 */
export async function sendInstantTestNotification(
  customSchedule?: TruckSchedule
): Promise<{ title: string; body: string }> {
  const alertContent = formatCollectionAlert(customSchedule);

  if (Platform.OS === 'web') {
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        let perm = window.Notification.permission;
        if (perm === 'default') {
          perm = await window.Notification.requestPermission();
        }
        if (perm === 'granted') {
          new window.Notification(alertContent.title, { body: alertContent.body });
        }
      }
    } catch (e) {
      console.log('Web Notification error:', e);
    }
    return alertContent;
  }

  Alert.alert(alertContent.title, alertContent.body, [{ text: 'OK' }]);
  return alertContent;
}
