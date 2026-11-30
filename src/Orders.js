import React, { useState, useEffect, useContext, useCallback } from "react";
import {
  } from "react-native";
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createMaterialTopTabNavigator } from "@react-navigation/material-top-tabs";
import { useFocusEffect } from "@react-navigation/native";
import * as Battery from 'expo-battery';
import * as IntentLauncher from 'expo-intent-launcher';
import { EnteredOrdersList } from "./components/orders/EnteredOrders";
import { PostponeOrders } from "./components/orders/PostponeOrders";
import { AcceptedOrdersList } from "./components/orders/AcceptedOrders";
import { LanguageContext } from "./components/Language";
import { CustomTabBar } from "./components/CustomTabBar";
import { appAlert } from "./utils/appAlert";

const Tab = createMaterialTopTabNavigator();

export default function TabContent() {
  const lowPowerMode = Battery.useLowPowerMode();
  const [postponeOrderShow, setPostponeOrderShow] = useState(false);
  const { dictionary } = useContext(LanguageContext);

  // Battery saver can delay or drop order notifications: warn once each time
  // it is turned on, not every 30 seconds.
  useEffect(() => {
    if (!lowPowerMode) return;

    appAlert(
      dictionary?.['orders.lowPowerTitle'] || 'Low Power Mode is On',
      dictionary?.['orders.lowPowerBody'] || 'To receive notifications, please turn off Low Power Mode.',
      [
        { text: dictionary?.['cancel'] || 'Cancel', style: 'cancel' },
        {
          text: dictionary?.['orders.lowPowerSettings'] || 'Go to Settings',
          onPress: () => {
            IntentLauncher.startActivityAsync(
              IntentLauncher.ActivityAction.BATTERY_SAVER_SETTINGS
            ).catch(() => {});
          },
        },
      ]
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowPowerMode]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const loadStoredValue = async () => {
        try {
          const storedValue = await AsyncStorage.getItem('postponeOrderShow');
          if (!active) return;
          setPostponeOrderShow(storedValue !== null ? JSON.parse(storedValue) : false);
        } catch (error) {
          console.error('Failed to load stored value', error);
        }
      };

      loadStoredValue();
      return () => {
        active = false;
      };
    }, [])
  );

  return (
    <Tab.Navigator
      screenOptions={{
        tabBarLabelStyle: {
          fontSize: 15,
        },
        tabBarItemStyle: {
          minWidth: 0,
          paddingHorizontal: 10,
        },
        tabBarStyle: {
          elevation: 0,
          shadowOpacity: 0,
        },
      }}
      tabBar={(props) => <CustomTabBar {...props} />}
    >
      <Tab.Screen
        name="EnteredOrders"
        component={EnteredOrdersList}
        options={{ tabBarLabel: dictionary["nav.pendingOrders"] }}
      />

      {postponeOrderShow && (
        <Tab.Screen
          name="PlannedOrders"
          component={PostponeOrders}
          options={{ tabBarLabel: dictionary["nav.plannedOrders"] }}
        />
      )}

      <Tab.Screen
        name="AcceptedOrders"
        component={AcceptedOrdersList}
        options={{ tabBarLabel: dictionary["nav.acceptedOrders"] }}
      />
    </Tab.Navigator>
  );
}
