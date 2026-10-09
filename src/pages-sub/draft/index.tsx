import { View, Text, Image } from '@tarojs/components';
import BasePage from '@/components/base-page';
import ConfirmDialog from '@/components/confirm-dialog';
import DesignThumb from '@/components/design-thumb';
import IconDraftDel from '@/assets/svgs/draft_del.svg';
import { useDraftLogic } from './index.logic';
import './index.scss';

/**
 * 草稿箱（用户 2026-10-09 的设计图）
 *
 * 一张卡片 = 一条草稿：缩略图（实时渲染的设计）+ 机型名 + 规格 + 最后编辑时间 + 右侧垃圾桶；
 * 列表底部「到底啦 ~」；删之前弹确认（公共弹窗 `components/confirm-dialog`）。
 * 点卡片回编辑页接着改（`?draftId=xxx`）。
 */
export default function DraftPage() {
  const {
    drafts,
    deleteTarget,
    handleEdit,
    handleDeleteClick,
    closeDeleteDialog,
    handleDeleteConfirm,
  } = useDraftLogic();

  return (
    <BasePage navTitle='草稿箱'>
      {drafts.length === 0 ? (
        <View className='draft-empty'>
          <Text className='draft-empty-text'>暂无草稿</Text>
        </View>
      ) : (
        <View className='draft-list'>
          {drafts.map((draft) => (
            <View className='draft-card' key={draft.id} onClick={() => handleEdit(draft)}>
              {/* 缩略图 = 整块设计缩进 80×80（框由 `.draft-thumb` 给，和确认订单页同一个口径） */}
              <View className='draft-thumb'>
                <DesignThumb design={draft.design} />
              </View>

              <View className='draft-info'>
                <View className='draft-text'>
                  <Text className='draft-title'>{draft.title}</Text>
                  <Text className='draft-spec'>{draft.spec}</Text>
                </View>
                <Text className='draft-time'>最后编辑时间：{draft.savedAt}</Text>
              </View>

              {/* 垃圾桶：**绝对定位、脱离文档流**（用户 2026-10-09）—— 参与布局会挤掉文字宽度，
                  把「最后编辑时间」挤换行；卡内上下居中。
                  **点击区 40×40**（图标仍 16×16）：用户 2026-10-09 说原来 16×16 不好点。
                  点它不能顺带触发卡片的「进编辑」，所以要 stopPropagation */}
              <View
                className='draft-del'
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteClick(draft);
                }}
              >
                <Image className='draft-del-icon' src={IconDraftDel} />
              </View>
            </View>
          ))}

          <View className='draft-end'>
            <Text className='draft-end-text'>到底啦 ~</Text>
          </View>
        </View>
      )}

      {/* 删除确认（用户 2026-10-09：样式同「前景图缺失」那份 → 已抽成公共弹窗） */}
      <ConfirmDialog
        visible={!!deleteTarget}
        title='删除'
        content='确认删除该草稿吗？删除后无法找回'
        onClose={closeDeleteDialog}
        onConfirm={handleDeleteConfirm}
      />
    </BasePage>
  );
}
