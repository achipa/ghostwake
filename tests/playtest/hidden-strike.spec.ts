import { expect, test } from '@playwright/test';
import { button, continueFlight, evidence, piece, resetAfterLoss, resolve, start, step, survey } from './board';

test('same-site and changed-site retries look identical before the next upload', async ({page,context}) => {
  test.setTimeout(65_000);
  const other = await context.newPage();
  const boards = [page,other];
  await Promise.all(boards.map(async (board,retrySeed) => {
    await start(board,0,retrySeed);
    await survey(board,'barnard-b',false);
    await resolve(board);
    await expect(button(board,'Interceptor Mk 1 destroyed at Barnard b, map 3')).toBeVisible();
    await continueFlight(board);
    await expect(button(board,'Upload at Earth, map 7')).toBeVisible();
    await continueFlight(board);
    await expect(button(board,'Earth lost')).toBeVisible({timeout:10_000});
    await resetAfterLoss(board);
    await expect(evidence(board)).toContainText('Last cycle: yard sighted at Barnard b, map 4');
    await expect(evidence(board)).toContainText('No current evidence.');
    await survey(board,'barnard-b');
    await step(board,4);
    await piece(board,'recon').press('Enter');
    await expect(board.getByRole('img',{name:/Locked Shipyard|Last known Shipyard/})).toHaveCount(0);
  }));
  for (const name of ['Evidence','Scanner Mk 1 orders','Timeline','Star map']) {
    const snapshot = (board: typeof page) => (name === 'Star map' ? board.getByRole('group',{name})
      : board.getByRole('region',{name,exact:true})).ariaSnapshot();
    expect(await snapshot(page)).toBe(await snapshot(other));
  }
  await Promise.all(boards.map(async (board,index) => {
    await resolve(board);
    await expect(button(board,'Interceptor Mk 1 destroyed at Barnard b, map 3')).toBeVisible();
    await continueFlight(board);
    await expect(button(board,'Upload at Earth, map 7')).toBeVisible();
    await button(board,'Upload at Earth, map 7').click();
    await expect(button(board,'Sample at Barnard b, map 4')).toBeVisible();
    await expect(evidence(board)).toContainText(index === 0 ? 'Shipyard' : 'No contacts');
    await expect(board.getByRole('img',{name:/Shipyard at Ross 128 b/})).toHaveCount(0);
  }));
});
