import React, { useState, useEffect, useCallback, useRef, useContext } from 'react';
import { View, FlatList, StyleSheet, Pressable } from 'react-native';
import { Text } from 'react-native-paper';
import { createAudioPlayer } from 'expo-audio';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import useErrorDisplay from '../../hooks/useErrorDisplay';
import { LanguageContext } from '../Language';
import { productColors as C, translate } from '../products/productsUi';
import { NOTIFICATION_SOUNDS, DEFAULT_SOUND_ID } from '../../utils/notificationSounds';
import notificationManager from '../../utils/NotificationManager';
import useListBottomPadding from "../../utils/useListBottomPadding";

const musicList = NOTIFICATION_SOUNDS;

const NotificationScreen = () => {
    const soundRef = useRef(null);
    const [playingMusicId, setPlayingMusicId] = useState(null);
    const [selectedMusic, setSelectedMusic] = useState(null);
    const { dictionary } = useContext(LanguageContext);
    const listBottom = useListBottomPadding();
    const t = useCallback((key, fallback, vars) => translate(dictionary, key, fallback, vars), [dictionary]);
    const { errorDisplay, setError, clearError } = useErrorDisplay({ showInline: true, style: styles.errorDisplay });

    useEffect(() => {
        const loadSavedMusic = async () => {
            try {
                const savedMusicId = await AsyncStorage.getItem('selectedMusicId');
                setSelectedMusic(savedMusicId || DEFAULT_SOUND_ID);
            } catch (error) {
                console.log('Error loading saved music:', error);
                setError('STORAGE_ERROR', 'Failed to load notification preferences');
            }
        };
        loadSavedMusic();
    }, []);

    useEffect(() => {
        return () => {
            releasePlayer();
        };
    }, []);

    // Leaving the screen stops a preview.
    useFocusEffect(
        useCallback(() => {
            return () => {
                releasePlayer();
                setPlayingMusicId(null);
            };
        }, [])
    );

    // Previews use createAudioPlayer, which is never released on its own.
    function releasePlayer() {
        const player = soundRef.current;
        soundRef.current = null;
        if (player) {
            player.pause();
            player.remove();
        }
    }

    // Play `musicId`, or stop it when it is already playing (unless `forcePlay`).
    const onPlaySound = async (musicId, source, { forcePlay = false } = {}) => {
        try {
            releasePlayer();

            if (playingMusicId === musicId && !forcePlay) {
                setPlayingMusicId(null);
                return;
            }

            const player = createAudioPlayer(source);
            soundRef.current = player;
            setPlayingMusicId(musicId);

            player.addListener('playbackStatusUpdate', (status) => {
                if (status.didJustFinish) {
                    setPlayingMusicId((current) => (current === musicId ? null : current));
                }
            });
            player.play();
        } catch (error) {
            console.log('Error playing sound:', error);
            setPlayingMusicId(null);
            setError('AUDIO_ERROR', 'Failed to play the sound');
        }
    };

    const onSelectMusic = async (id, title) => {
        setSelectedMusic(id);
        try {
            await AsyncStorage.setItem('selectedMusicId', id);
            await AsyncStorage.setItem('selectedMusicTitle', title);
            clearError();
        } catch (error) {
            console.log('Error saving selected music:', error);
            setError('STORAGE_ERROR', 'Failed to save notification preferences');
            return;
        }
        // Push notifications ring while the app is closed, so the backend has
        // to know the new sound too. A failure here is retried on next launch.
        notificationManager.updateSound().catch((error) => {
            console.log('Error sending notification sound to backend:', error);
        });
    };

    // Choosing a sound also plays it, so the merchant hears what they picked.
    const handleSelect = (item) => {
        onSelectMusic(item.id, item.title);
        onPlaySound(item.id, item.source, { forcePlay: true });
    };

    const renderItem = ({ item, index }) => {
        const selected = selectedMusic === item.id;
        const playing = playingMusicId === item.id;
        const first = index === 0;
        const last = index === musicList.length - 1;

        return (
            <View style={[styles.row, first && styles.rowFirst, last ? styles.rowLast : styles.rowDivider, selected && styles.rowSelected]}>
                <Pressable
                    style={({ pressed }) => [styles.selectArea, pressed && styles.pressed]}
                    onPress={() => handleSelect(item)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                >
                    <View style={[styles.radio, selected && styles.radioOn]}>
                        {selected && <View style={styles.radioDot} />}
                    </View>
                    <View style={styles.titleBlock}>
                        <Text style={[styles.title, selected && styles.titleSelected]}>{item.title}</Text>
                        {playing && <Text style={styles.playingText}>{t('st.playing', 'Playing…')}</Text>}
                    </View>
                </Pressable>
                <Pressable
                    style={({ pressed }) => [styles.playButton, playing && styles.playButtonActive, pressed && styles.pressed]}
                    onPress={() => onPlaySound(item.id, item.source)}
                    accessibilityRole="button"
                    accessibilityLabel={playing
                        ? t('st.stop', 'Stop {name}', { name: item.title })
                        : t('st.play', 'Play {name}', { name: item.title })}
                >
                    <MaterialCommunityIcons
                        name={playing ? 'stop' : 'play'}
                        size={22}
                        color={playing ? C.greenText : C.text}
                    />
                </Pressable>
            </View>
        );
    };

    return (
        <View style={styles.container}>
            {errorDisplay}
            <FlatList
                data={musicList}
                keyExtractor={(item) => item.id}
                renderItem={renderItem}
                extraData={[selectedMusic, playingMusicId, dictionary]}
                contentContainerStyle={[styles.list, { paddingBottom: 8 + listBottom }]}
                ListHeaderComponent={
                    <View style={styles.tip}>
                        <MaterialCommunityIcons name="information-outline" size={18} color={C.darkBlue} />
                        <Text style={styles.tipText}>
                            {t('st.soundTip', 'Plays when a new order arrives. Keep the phone off silent so you don’t miss orders.')}
                        </Text>
                    </View>
                }
                style={styles.flatList}
                accessibilityRole="radiogroup"
            />
        </View>
    );
};

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: C.screen,
    },
    flatList: {
        flex: 1,
    },
    list: {
        padding: 12,
        paddingBottom: 32,
    },
    tip: {
        flexDirection: 'row',
        gap: 10,
        padding: 12,
        marginBottom: 12,
        borderRadius: 14,
        backgroundColor: C.chipBg,
    },
    tipText: {
        flex: 1,
        fontSize: 13,
        lineHeight: 18,
        color: C.darkBlue,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 60,
        paddingRight: 8,
        backgroundColor: C.card,
        borderLeftWidth: 1,
        borderRightWidth: 1,
        borderColor: C.cardBorder,
    },
    rowFirst: {
        borderTopWidth: 1,
        borderTopLeftRadius: 18,
        borderTopRightRadius: 18,
    },
    rowLast: {
        borderBottomWidth: 1,
        borderBottomLeftRadius: 18,
        borderBottomRightRadius: 18,
    },
    rowDivider: {
        borderBottomWidth: 1,
        borderBottomColor: C.dividerSoft,
    },
    rowSelected: {
        backgroundColor: '#f5f9fe',
    },
    selectArea: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 60,
        paddingLeft: 14,
        paddingRight: 8,
    },
    radio: {
        width: 22,
        height: 22,
        borderRadius: 11,
        borderWidth: 2,
        borderColor: C.grey,
        alignItems: 'center',
        justifyContent: 'center',
    },
    radioOn: {
        borderColor: C.linkBlue,
    },
    radioDot: {
        width: 10,
        height: 10,
        borderRadius: 5,
        backgroundColor: C.linkBlue,
    },
    titleBlock: {
        flex: 1,
        gap: 1,
    },
    title: {
        fontSize: 15,
        fontWeight: '500',
        color: C.text,
    },
    titleSelected: {
        fontWeight: '600',
    },
    playingText: {
        fontSize: 12,
        fontWeight: '600',
        color: C.greenText,
    },
    playButton: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: '#f1f3f5',
        alignItems: 'center',
        justifyContent: 'center',
    },
    playButtonActive: {
        backgroundColor: C.greenBg,
    },
    pressed: {
        opacity: 0.7,
    },
    errorDisplay: {
        zIndex: 1000,
        width: '92%',
        alignSelf: 'center',
    },
});

export default NotificationScreen;
