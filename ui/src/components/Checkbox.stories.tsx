import type { Meta, StoryObj } from "@storybook/react-vite";
import { Checkbox } from "./Checkbox";

const meta = {
  title: "Choices/Checkbox",
  component: Checkbox,
  args: { children: "Xem cả chạy thử" },
} satisfies Meta<typeof Checkbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unticked: Story = {};
export const Ticked: Story = { args: { defaultSelected: true } };
export const Some: Story = { args: { isIndeterminate: true, children: "Chọn cả ngày" } };
export const NoWords: Story = { args: { children: undefined, "aria-label": "Chọn vé 18:00" } };
export const Disabled: Story = { args: { isDisabled: true } };
