import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from 'expo-secure-store';

// storing data into Async Storage
export const storeData = async (key, value) => {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.log(e.message);
    }
  };

  // getting data from Async Storage
  export const getData = async (key) => {
    try {
      const savedValue = await AsyncStorage.getItem(key);
      const currentUser = JSON.parse(savedValue);

      if (currentUser !== null) {
        return currentUser;
      }
    } catch (e) {
      console.log(e.message);
    }
};

  // getting data from secure Storage
  export const getSecureData = async (key) => {
    try {
      const savedValue = await SecureStore.getItemAsync(key);
      const currentUser = JSON.parse(savedValue);

      if (currentUser !== null) {
        return currentUser;
      }
    } catch (e) {
      console.log(e.message);
    }
  };

  // remove data from Async Storage
  export const removeData = async (keys) => {
    try {
      if (Array.isArray(keys)) {
        await AsyncStorage.multiRemove(keys);
        console.log(`Removed multiple keys: ${keys.join(', ')}`);
      } else {
        await AsyncStorage.removeItem(keys);
        console.log(`Removed key: ${keys}`);
      }
      return true;
    } catch (e) {
      console.log(`Error removing data:`, e.message);
      return false;
    }
  };
    