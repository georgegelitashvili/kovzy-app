import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { Menu } from "react-native-paper";
import { productColors as C } from "../products/productsUi";

/**
 * Language picker as a dropdown menu anchored under its trigger.
 *
 * `children` renders the trigger: ({ open, openMenu }) => element. The menu
 * closes on a pick or a tap outside, and the current language has a check.
 * Pass `open` and `onOpenChange` to open it from elsewhere (a whole settings
 * row) while it stays attached to the trigger.
 */
export default function LanguageDropdown({ languages, value, onSelect, children, open: openProp, onOpenChange }) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const pick = (code) => {
    setOpen(false);
    if (code && code !== value) {
      onSelect(code);
    }
  };

  return (
    <Menu
      visible={open}
      onDismiss={() => setOpen(false)}
      anchor={children({ open, openMenu: () => setOpen(true) })}
      anchorPosition="bottom"
      contentStyle={styles.menu}
    >
      {languages.map((lang) => {
        const selected = lang.value === value;
        return (
          <Menu.Item
            key={lang.value}
            title={lang.label}
            onPress={() => pick(lang.value)}
            trailingIcon={selected ? "check" : undefined}
            titleStyle={[styles.title, selected && styles.titleSelected]}
            style={[styles.item, selected && styles.itemSelected]}
            accessibilityState={{ selected }}
          />
        );
      })}
    </Menu>
  );
}

const styles = StyleSheet.create({
  menu: {
    marginTop: 6,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: "#fff",
  },
  item: {
    minWidth: 200,
    height: 44,
    marginHorizontal: 6,
    borderRadius: 10,
  },
  itemSelected: {
    backgroundColor: C.screen,
  },
  title: {
    fontSize: 15,
    fontWeight: "500",
    color: C.text,
  },
  titleSelected: {
    fontWeight: "700",
  },
});
