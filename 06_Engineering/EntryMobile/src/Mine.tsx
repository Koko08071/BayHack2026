/**
 * 「我的」页：按约定先留空，只保留与首页同款的页头标题占位。
 * 下一步在这里接入收藏 / 我的图纸 / 设置等内容。
 */
export function Mine() {
  return (
    <div className="mine">
      <header className="masthead masthead--mine">
        <h1 className="masthead__title masthead__title--mine">我的</h1>
      </header>
    </div>
  )
}
