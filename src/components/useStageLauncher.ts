import { useCallback } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation/AppNavigator';
import { useDialog } from './AppDialog';
import { useT } from '../i18n/LanguageContext';
import { getEraLabel } from '../constants/game';
import {
  type StageDef, pairGoals, placementLimits, FRISE_STAGE_MISTAKES,
} from '../services/campaignService';

type Nav = NativeStackNavigationProp<RootStackParamList>;

/**
 * Présente une étape (règle + objectifs d'étoiles, et l'histoire du
 * chapitre la première fois), puis la lance dans le bon écran.
 */
export function useStageLauncher() {
  const navigation = useNavigation<Nav>();
  const dialog = useDialog();
  const t = useT();

  const go = useCallback((stage: StageDef, replace: boolean) => {
    if (stage.kind === 'avantapres') {
      if (replace) navigation.replace('AvantApres', { stageId: stage.id });
      else navigation.navigate('AvantApres', { stageId: stage.id });
    } else if (stage.kind === 'frise') {
      if (replace) navigation.replace('Frise', { stageId: stage.id });
      else navigation.navigate('Frise', { stageId: stage.id });
    } else if (replace) {
      navigation.replace('Jeu', { mode: 'campagne', stageId: stage.id });
    } else {
      navigation.navigate('Jeu', { mode: 'campagne', stageId: stage.id });
    }
  }, [navigation]);

  const starsText = useCallback((stage: StageDef): string => {
    if (stage.kind === 'avantapres') {
      const [a, b, c] = pairGoals(stage.count);
      return t('campaign.goals.pairs', { a, b, c, total: stage.count });
    }
    if (stage.kind === 'frise') return t('campaign.goals.frise', { n: FRISE_STAGE_MISTAKES + 1 });
    const [a, b, c] = placementLimits(stage);
    return t('campaign.goals.placement', { a, b, c });
  }, [t]);

  const launch = useCallback((stage: StageDef, opts: { replace?: boolean; showStory?: boolean } = {}) => {
    const isWeek = stage.id.startsWith('w:');
    const story = opts.showStory && !isWeek ? `${t(`campaign.chapters.${stage.chapter}.intro`)}\n\n` : '';
    const rule = t(`campaign.kinds.${stage.kind}.rule`, { n: stage.count, era: getEraLabel(stage.chapter) });
    dialog.show({
      title: `${isWeek ? t('campaign.expedition') : getEraLabel(stage.chapter)}, ${t(`campaign.kinds.${stage.kind}.name`)}`,
      message: `${story}${rule}\n\n${starsText(stage)}`,
      buttons: [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('campaign.start'), onPress: () => go(stage, !!opts.replace) },
      ],
    });
  }, [dialog, go, starsText, t]);

  return { launch, go };
}
